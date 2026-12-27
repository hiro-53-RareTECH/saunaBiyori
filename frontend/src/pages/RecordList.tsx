import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ApiError } from '../api/client'
import {
  deleteRecord,
  listRecords,
  RECORD_SORT_KEYS,
  setFavorite,
  type RecordListItem,
  type RecordPage,
  type RecordSortKey,
  type SaunaRecord,
} from '../api/records'
import { AppLogo } from '../components/AppLogo'
import { Button } from '../components/Button'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { FormAlert } from '../components/FormAlert'
import { HeartIcon, PencilIcon, PersonIcon, PlusIcon, StarIcon, TrashIcon } from '../components/icons'
import { PageLayout } from '../components/PageLayout'
import { PhotoImage } from '../components/PhotoImage'
import { PhotoPlaceholder } from '../components/PhotoPlaceholder'
import { useRefetchOnPhotoError } from '../components/useRefetchOnPhotoError'
import { formatVisitDay } from '../lib/date'

const SORT_LABELS: Record<RecordSortKey, string> = {
  new: '新しい順',
  old: '古い順',
  rating: '評価が高い順',
  favorite: 'お気に入り優先',
}

function parseSort(value: string | null): RecordSortKey {
  return RECORD_SORT_KEYS.find((key) => key === value) ?? 'new'
}

function parsePage(value: string | null): number {
  return value !== null && /^[1-9]\d*$/.test(value) ? Number(value) : 1
}

/**
 * サウナ記録の一覧（/records?sort=&page=）。並び順とページは URL のクエリで持つ（リロードしても保たれる）。
 * カードの鉛筆で編集画面へ、ゴミ箱で確認ダイアログ → 削除して一覧を再取得する。
 * 削除でそのページが空になったら、API が最後のページを返すので1つ前のページを表示する（docs/decisions.md #53・#55）。
 * カードのハートはお気に入りの登録・解除。結果を待たずに表示を切り替え、失敗したら元に戻してエラーを出す。
 * 「お気に入り優先」の並びのときだけ、成功後に一覧を取り直す（#56）。
 */
export default function RecordList() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const sort = parseSort(searchParams.get('sort'))
  const page = parsePage(searchParams.get('page'))
  const queryClient = useQueryClient()
  /** 確認ダイアログで削除しようとしている記録 */
  const [deleting, setDeleting] = useState<RecordListItem | null>(null)
  /** お気に入りの切り替えに失敗したか（次に成功したら消す） */
  const [favoriteFailed, setFavoriteFailed] = useState(false)

  const query = useQuery({
    queryKey: ['records', 'list', sort, page],
    queryFn: () => listRecords(sort, page),
    // ページ・並びを変えている間も前の一覧を表示しておく
    placeholderData: keepPreviousData,
  })
  // サムネイルの署名付きURLが期限切れなら一覧を取り直す
  const handlePhotoError = useRefetchOnPhotoError(query)

  // 範囲外のページ（最後のページが返る）や不正なクエリのときは、URL を実際に表示している状態に直す
  const shownPage = query.isPlaceholderData ? undefined : query.data?.page
  useEffect(() => {
    if (shownPage === undefined) return
    if (searchParams.get('sort') !== sort || searchParams.get('page') !== String(shownPage)) {
      setSearchParams({ sort, page: String(shownPage) }, { replace: true })
    }
  }, [shownPage, sort, searchParams, setSearchParams])

  const finishDelete = (id: number) => {
    setDeleting(null)
    queryClient.removeQueries({ queryKey: ['records', id] })
    void queryClient.invalidateQueries({ queryKey: ['records', 'list'] })
    // 総記録数（totalCount）が変わるので、マイページを開いたときに取り直す
    void queryClient.invalidateQueries({ queryKey: ['profile'] })
  }
  const remove = useMutation({
    mutationFn: (id: number) => deleteRecord(id),
    onSuccess: (_, id) => finishDelete(id),
    // 別のタブなどで削除済み（404）なら、削除できたのと同じく一覧を取り直す
    onError: (error, id) => {
      if (error instanceof ApiError && error.status === 404) finishDelete(id)
    },
  })
  const { reset: resetRemove } = remove
  const cancelDelete = useCallback(() => {
    setDeleting(null)
    resetRemove()
  }, [resetRemove])

  /** 表示中の一覧のキャッシュで、1件の favorite を書き換える */
  const setListFavorite = (key: readonly unknown[], id: number, favorite: boolean) => {
    queryClient.setQueryData<RecordPage>(key, (old) =>
      old && { ...old, records: old.records.map((r) => (r.id === id ? { ...r, favorite } : r)) },
    )
  }
  const toggleFavorite = useMutation({
    mutationFn: ({ id, favorite }: { id: number; favorite: boolean }) => setFavorite(id, favorite),
    // 結果を待たずに表示を切り替える。押すたびに押した後の状態を送るので、連打しても最後の状態になる
    onMutate: async ({ id, favorite }) => {
      const key = ['records', 'list', sort, page] as const
      await queryClient.cancelQueries({ queryKey: key })
      setListFavorite(key, id, favorite)
      return { key }
    },
    onError: (error, { id, favorite }, context) => {
      // 別のタブなどで削除済み（404）なら、削除と同じく一覧を取り直す（エラーは出さない）
      if (error instanceof ApiError && error.status === 404) {
        queryClient.removeQueries({ queryKey: ['records', id] })
        void queryClient.invalidateQueries({ queryKey: ['records', 'list'] })
        return
      }
      if (context) setListFavorite(context.key, id, !favorite)
      setFavoriteFailed(true)
    },
    onSuccess: (_, { id, favorite }) => {
      setFavoriteFailed(false)
      queryClient.setQueryData<SaunaRecord>(['records', id], (old) => old && { ...old, favorite })
      // 「お気に入り優先」なら並びが変わるので取り直す。それ以外は表示中の並びは変わらないので、ほかのキャッシュを古い扱いにするだけ
      void queryClient.invalidateQueries({
        queryKey: ['records', 'list'],
        refetchType: sort === 'favorite' ? 'active' : 'none',
      })
    },
  })

  const changeSort = (next: RecordSortKey) => {
    // 並びを変えたら1ページ目へ（docs/screens.md）
    setSearchParams({ sort: next, page: '1' })
  }

  const changePage = (next: number) => {
    setSearchParams({ sort, page: String(next) })
    window.scrollTo({ top: 0 })
  }

  const header = (
    <div className="flex items-center justify-between">
      <p className="flex items-center gap-2 font-heading text-base font-bold">
        <AppLogo size="sm" />
        サウナ日和
      </p>
      <Link
        to="/mypage"
        aria-label="マイページ"
        className="inline-flex size-10 items-center justify-center rounded-full bg-surface text-ink shadow-card hover:bg-primary-soft/50"
      >
        <PersonIcon className="size-5" />
      </Link>
    </div>
  )

  return (
    <PageLayout header={header} width="wide">
      <h1 className="sr-only">サウナ記録一覧</h1>

      <div className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1 md:-mx-10 md:px-10" role="group" aria-label="並び替え">
        {RECORD_SORT_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === sort}
            onClick={() => changeSort(key)}
            className="shrink-0 rounded-full border border-line bg-surface px-4 py-1.5 text-xs font-bold whitespace-nowrap text-ink aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-white"
          >
            {SORT_LABELS[key]}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-1 flex-col gap-4">
        <FormAlert>
          {favoriteFailed ? 'お気に入りを変更できませんでした。時間をおいてもう一度お試しください' : undefined}
        </FormAlert>
        {query.isError ? (
          <FormAlert>記録を読み込めませんでした。時間をおいてもう一度お試しください</FormAlert>
        ) : !query.data ? (
          <p role="status" className="text-center text-sm text-muted">
            読み込み中…
          </p>
        ) : query.data.records.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
            <p className="text-sm text-muted">まだ記録がありません</p>
            <Button onClick={() => navigate('/records/new')}>記録を作成する</Button>
          </div>
        ) : (
          <>
            <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {query.data.records.map((record) => (
                <li key={record.id} className="flex">
                  <RecordCard
                    record={record}
                    onToggleFavorite={() => toggleFavorite.mutate({ id: record.id, favorite: !record.favorite })}
                    onDelete={() => setDeleting(record)}
                    onPhotoError={handlePhotoError}
                  />
                </li>
              ))}
            </ul>
            <Pagination current={query.data.page} total={query.data.totalPages} onChange={changePage} />
          </>
        )}
      </div>

      <Link
        to="/records/new"
        aria-label="記録を作成"
        className="fixed right-[max(1.5rem,calc(50%-195px+1.5rem))] bottom-8 md:right-[max(2.5rem,calc(50%-24rem+2.5rem))] lg:right-[max(2.5rem,calc(50%-36rem+2.5rem))] md:bottom-16 inline-flex size-14 items-center justify-center rounded-full bg-primary text-white shadow-button hover:brightness-95"
      >
        <PlusIcon className="size-6" />
      </Link>

      <ConfirmDialog
        open={deleting !== null}
        title="本当に削除しますか？"
        description="この操作は取り消せません。サウナ記録が完全に削除されます。"
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onCancel={cancelDelete}
        pending={remove.isPending}
        error={remove.isError ? '削除できませんでした。時間をおいてもう一度お試しください' : undefined}
      />
    </PageLayout>
  )
}

function RecordCard({
  record,
  onToggleFavorite,
  onDelete,
  onPhotoError,
}: {
  record: RecordListItem
  onToggleFavorite: () => void
  onDelete: () => void
  onPhotoError: () => void
}) {
  const thumbnailClass = 'size-24 shrink-0 rounded-field [&>svg]:w-10'
  return (
    <article className="relative flex flex-1 gap-3 rounded-card bg-surface p-4 shadow-card">
      {/* サムネイル（sort_order 0 の写真）。写真がなければプレースホルダー */}
      {record.thumbnailUrl ? (
        <PhotoImage
          src={record.thumbnailUrl}
          alt={`${record.saunaName}の写真`}
          className={thumbnailClass}
          onError={onPhotoError}
        />
      ) : (
        <PhotoPlaceholder className={thumbnailClass} />
      )}

      <div className="min-w-0 flex-1">
        <h2 className="text-base break-words">
          {/* カード全体を押せるようにリンクを広げる。右のボタンはその上に重ねる */}
          <Link to={`/records/${record.id}`} className="after:absolute after:inset-0 after:rounded-card">
            {record.saunaName}
          </Link>
        </h2>
        <p className="mt-0.5 text-xs text-muted">{formatVisitDay(record.visitDay)}</p>
        <p className="mt-1 flex items-center gap-1 font-heading text-sm font-bold">
          <StarIcon className="size-4 text-primary" />
          <span aria-label={`総合評価 ${record.overallScore.toFixed(1)}`}>{record.overallScore.toFixed(1)}</span>
        </p>
        <ul className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-primary-dark">
          <ScoreChip label="サウナ室" value={record.saunaRoom} />
          <ScoreChip label="水風呂" value={record.coldBath} />
          <ScoreChip label="休憩" value={record.relaxationArea} />
        </ul>
        {record.feedback && (
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed break-words text-muted">{record.feedback}</p>
        )}
      </div>

      <div className="relative z-10 flex shrink-0 flex-col items-center gap-2 text-primary-dark">
        <button
          type="button"
          aria-label={`${record.saunaName}をお気に入り`}
          aria-pressed={record.favorite}
          onClick={onToggleFavorite}
          className="inline-flex size-8 items-center justify-center"
        >
          <HeartIcon filled={record.favorite} className="size-5" />
        </button>
        <Link
          to={`/records/${record.id}/edit`}
          aria-label={`${record.saunaName}を編集`}
          className="inline-flex size-8 items-center justify-center text-muted hover:text-ink"
        >
          <PencilIcon />
        </Link>
        <button
          type="button"
          aria-label={`${record.saunaName}を削除`}
          onClick={onDelete}
          className="inline-flex size-8 items-center justify-center text-danger"
        >
          <TrashIcon />
        </button>
      </div>
    </article>
  )
}

function ScoreChip({ label, value }: { label: string; value: number }) {
  return (
    <li className="rounded-full bg-primary-soft px-2 py-0.5">
      {label} {value.toFixed(1)}
    </li>
  )
}

function Pagination({ current, total, onChange }: { current: number; total: number; onChange: (page: number) => void }) {
  if (total <= 1) return null
  return (
    <nav aria-label="ページ" className="flex flex-wrap justify-center gap-2 py-2">
      {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`${n}ページ目`}
          aria-current={n === current ? 'page' : undefined}
          onClick={() => onChange(n)}
          className="inline-flex size-9 items-center justify-center rounded-full border border-line bg-surface text-sm font-bold text-ink aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white"
        >
          {n}
        </button>
      ))}
    </nav>
  )
}
