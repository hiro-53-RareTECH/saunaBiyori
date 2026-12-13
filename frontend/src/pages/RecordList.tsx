import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { listRecords, RECORD_SORT_KEYS, type RecordListItem, type RecordSortKey } from '../api/records'
import { AppLogo } from '../components/AppLogo'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { HeartIcon, PencilIcon, PersonIcon, PlusIcon, StarIcon, TrashIcon } from '../components/icons'
import { PageLayout } from '../components/PageLayout'
import { PhotoPlaceholder } from '../components/PhotoPlaceholder'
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
 * カードのハート・鉛筆・ゴミ箱は表示だけ。2章の編集・削除とお気に入りで動かす（docs/decisions.md #54）。
 */
export default function RecordList() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const sort = parseSort(searchParams.get('sort'))
  const page = parsePage(searchParams.get('page'))

  const query = useQuery({
    queryKey: ['records', 'list', sort, page],
    queryFn: () => listRecords(sort, page),
    // ページ・並びを変えている間も前の一覧を表示しておく
    placeholderData: keepPreviousData,
  })

  // 範囲外のページ（最後のページが返る）や不正なクエリのときは、URL を実際に表示している状態に直す
  const shownPage = query.isPlaceholderData ? undefined : query.data?.page
  useEffect(() => {
    if (shownPage === undefined) return
    if (searchParams.get('sort') !== sort || searchParams.get('page') !== String(shownPage)) {
      setSearchParams({ sort, page: String(shownPage) }, { replace: true })
    }
  }, [shownPage, sort, searchParams, setSearchParams])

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
    <PageLayout header={header}>
      <h1 className="sr-only">サウナ記録一覧</h1>

      <div className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1" role="group" aria-label="並び替え">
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
            <ul className="flex flex-col gap-4">
              {query.data.records.map((record) => (
                <li key={record.id}>
                  <RecordCard record={record} />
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
        className="fixed right-[max(1.5rem,calc(50%-195px+1.5rem))] bottom-8 inline-flex size-14 items-center justify-center rounded-full bg-primary text-white shadow-button hover:brightness-95"
      >
        <PlusIcon className="size-6" />
      </Link>
    </PageLayout>
  )
}

function RecordCard({ record }: { record: RecordListItem }) {
  return (
    <article className="relative flex gap-3 rounded-card bg-surface p-4 shadow-card">
      {/* 写真は 3章。それまでは常にプレースホルダー */}
      <PhotoPlaceholder className="size-24 shrink-0 rounded-field [&>svg]:w-10" />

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

      {/* お気に入り（2章のお気に入り）、編集・削除（2章の編集・削除）で動かす。それまでは表示だけ */}
      <div className="relative z-10 flex shrink-0 flex-col items-center gap-2 text-primary-dark">
        <button
          type="button"
          aria-label={record.favorite ? 'お気に入り登録済み' : 'お気に入り未登録'}
          className="inline-flex size-8 items-center justify-center"
        >
          <HeartIcon filled={record.favorite} className="size-5" />
        </button>
        <button type="button" aria-label="編集" className="inline-flex size-8 items-center justify-center text-muted">
          <PencilIcon />
        </button>
        <button type="button" aria-label="削除" className="inline-flex size-8 items-center justify-center text-danger">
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
