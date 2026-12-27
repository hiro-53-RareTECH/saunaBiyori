import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { deleteRecord, getRecord, setFavorite, type SaunaRecord } from '../api/records'
import { BackButton } from '../components/BackButton'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { FormAlert } from '../components/FormAlert'
import { DropIcon, HeartIcon, LeafIcon, PencilIcon, StarIcon, ThermometerIcon, TrashIcon } from '../components/icons'
import { PageLayout } from '../components/PageLayout'
import { PhotoImage } from '../components/PhotoImage'
import { PhotoPlaceholder } from '../components/PhotoPlaceholder'
import { RecordNotFound } from '../components/RecordNotFound'
import { useRefetchOnPhotoError } from '../components/useRefetchOnPhotoError'
import { formatVisitDay } from '../lib/date'

/**
 * サウナ記録の閲覧（/records/{id}）。
 * 写真は横スクロールで切り替え、下の点で何枚目かを表す（写真がなければプレースホルダー）。署名付きURLが期限切れなら取り直す。
 * 右上のハートはお気に入りの登録・解除で、結果を待たずに表示を切り替え、失敗したら元に戻してエラーを出す（docs/decisions.md #56）。
 * 削除は確認ダイアログの OK で行い、一覧へ履歴を置き換えて移動する（戻るで削除済みの記録を開かない）。
 */
export default function RecordDetail() {
  const { id: idParam = '' } = useParams()
  const id = /^\d+$/.test(idParam) ? Number(idParam) : null
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  /** お気に入りの切り替えに失敗したか（次に成功したら消す） */
  const [favoriteFailed, setFavoriteFailed] = useState(false)

  const query = useQuery({
    queryKey: ['records', id],
    queryFn: () => getRecord(id!),
    enabled: id !== null,
  })
  const handlePhotoError = useRefetchOnPhotoError(query)

  const setDetailFavorite = (favorite: boolean) => {
    queryClient.setQueryData<SaunaRecord>(['records', id], (old) => old && { ...old, favorite })
  }
  const toggleFavorite = useMutation({
    mutationFn: (favorite: boolean) => setFavorite(id!, favorite),
    // 結果を待たずに表示を切り替える。押すたびに押した後の状態を送るので、連打しても最後の状態になる
    onMutate: async (favorite) => {
      await queryClient.cancelQueries({ queryKey: ['records', id], exact: true })
      setDetailFavorite(favorite)
    },
    onError: (error, favorite) => {
      // 別のタブなどで削除済み（404）なら取り直す → 404 で「記録が見つかりません」（エラーは出さない）
      if (error instanceof ApiError && error.status === 404) {
        void queryClient.invalidateQueries({ queryKey: ['records', id], exact: true })
        return
      }
      setDetailFavorite(!favorite)
      setFavoriteFailed(true)
    },
    onSuccess: () => {
      setFavoriteFailed(false)
      // 一覧に戻ったときに取り直すよう、古い扱いにしておく
      void queryClient.invalidateQueries({ queryKey: ['records', 'list'], refetchType: 'none' })
    },
  })

  const leaveDeleted = () => {
    queryClient.removeQueries({ queryKey: ['records', id] })
    void queryClient.invalidateQueries({ queryKey: ['records', 'list'] })
    // 総記録数（totalCount）が変わるので、マイページを開いたときに取り直す
    void queryClient.invalidateQueries({ queryKey: ['profile'] })
    navigate('/records', { replace: true })
  }
  const remove = useMutation({
    mutationFn: () => deleteRecord(id!),
    onSuccess: leaveDeleted,
    // 別のタブなどで削除済み（404）なら、削除できたのと同じく一覧へ
    onError: (error) => {
      if (error instanceof ApiError && error.status === 404) leaveDeleted()
    },
  })
  const { reset: resetRemove } = remove
  const cancelDelete = useCallback(() => {
    setConfirming(false)
    resetRemove()
  }, [resetRemove])

  if (id === null || (query.error instanceof ApiError && query.error.status === 404)) {
    return (
      <PageLayout header={<BackButton to="/records" />} width="medium">
        <RecordNotFound />
      </PageLayout>
    )
  }

  if (query.isError) {
    return (
      <PageLayout header={<BackButton to="/records" />} width="medium">
        <FormAlert>記録を読み込めませんでした。時間をおいてもう一度お試しください</FormAlert>
      </PageLayout>
    )
  }

  if (!query.data) {
    return (
      <PageLayout header={<BackButton to="/records" />} width="medium">
        <p role="status" className="text-center text-sm text-muted">
          読み込み中…
        </p>
      </PageLayout>
    )
  }

  const record = query.data

  return (
    <PageLayout width="medium">
      {/* 写真の枠。下の内容は重ねず、写真を下端まで表示する（docs/decisions.md #64） */}
      <div className="relative -mx-6 -mt-6 md:-mx-10 md:-mt-8">
        <PhotoCarousel photos={record.photos} onPhotoError={handlePhotoError} />
        <div className="absolute top-6 left-6 md:left-10">
          <BackButton to="/records" />
        </div>
        <button
          type="button"
          aria-label="お気に入り"
          aria-pressed={record.favorite}
          onClick={() => toggleFavorite.mutate(!record.favorite)}
          className="absolute top-6 right-6 inline-flex md:right-10 size-10 items-center justify-center rounded-full bg-surface text-primary shadow-card"
        >
          <HeartIcon filled={record.favorite} className="size-5" />
        </button>
      </div>

      <div className="flex flex-col gap-6 pt-6">
        <FormAlert>
          {favoriteFailed ? 'お気に入りを変更できませんでした。時間をおいてもう一度お試しください' : undefined}
        </FormAlert>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl break-words">{record.saunaName}</h1>
            <p className="mt-1 text-xs text-muted">{formatVisitDay(record.visitDay)} 訪問</p>
          </div>
          <p className="flex shrink-0 items-center gap-1 font-heading text-3xl font-bold">
            <StarIcon className="size-6 text-primary" />
            <span aria-label={`総合評価 ${record.overallScore.toFixed(1)}`}>{record.overallScore.toFixed(1)}</span>
          </p>
        </div>

        <dl className="grid grid-cols-3 gap-2">
          <Score label="サウナ室" icon={<ThermometerIcon />} value={record.saunaRoom} />
          <Score label="水風呂" icon={<DropIcon />} value={record.coldBath} />
          <Score label="休憩" icon={<LeafIcon />} value={record.relaxationArea} />
        </dl>

        {record.feedback && (
          <section className="flex flex-col gap-2">
            <h2 className="text-sm">感想</h2>
            <p className="rounded-card bg-surface p-4 text-sm leading-relaxed whitespace-pre-wrap break-words shadow-card">
              {record.feedback}
            </p>
          </section>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Link
            to={`/records/${record.id}/edit`}
            className="flex items-center justify-center gap-2 rounded-full border border-primary bg-surface py-3 text-sm font-bold text-primary-dark hover:bg-primary-soft/40"
          >
            <PencilIcon />
            編集する
          </Link>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="flex items-center justify-center gap-2 rounded-full border border-danger bg-surface py-3 text-sm font-bold text-danger hover:bg-danger-soft/40"
          >
            <TrashIcon />
            削除する
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title="本当に削除しますか？"
        description="この操作は取り消せません。サウナ記録が完全に削除されます。"
        onConfirm={() => remove.mutate()}
        onCancel={cancelDelete}
        pending={remove.isPending}
        error={remove.isError ? '削除できませんでした。時間をおいてもう一度お試しください' : undefined}
      />
    </PageLayout>
  )
}

function Score({ label, icon, value }: { label: string; icon: ReactNode; value: number }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-field bg-surface py-3 shadow-card">
      <span className="text-primary-dark">{icon}</span>
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="font-heading text-base font-bold">{value.toFixed(1)}</dd>
    </div>
  )
}

/**
 * 写真の横スクロール（scroll-snap）。下の点で何枚目かを表し、点を押してもその写真へ移る（2枚以上のとき）。
 * 写真がなければプレースホルダー。
 */
function PhotoCarousel({ photos, onPhotoError }: { photos: SaunaRecord['photos']; onPhotoError: () => void }) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(0)

  if (photos.length === 0) return <PhotoPlaceholder className="h-72 w-full md:h-96 lg:h-[28rem]" />

  const show = (index: number) => {
    const el = scrollerRef.current
    // jsdom には scrollTo がない
    el?.scrollTo?.({ left: index * el.clientWidth, behavior: 'smooth' })
    setCurrent(index)
  }

  return (
    <section aria-roledescription="カルーセル" aria-label="写真" className="relative h-72 md:h-96 lg:h-[28rem]">
      <div
        ref={scrollerRef}
        onScroll={(e) => {
          const el = e.currentTarget
          if (el.clientWidth > 0) setCurrent(Math.round(el.scrollLeft / el.clientWidth))
        }}
        className="flex h-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {photos.map((photo, index) => (
          <PhotoImage
            key={photo.id}
            src={photo.url}
            alt={`写真 ${index + 1}/${photos.length}`}
            className="h-full w-full shrink-0 snap-center"
            onError={onPhotoError}
          />
        ))}
      </div>
      {photos.length > 1 && (
        <div className="absolute inset-x-0 bottom-2 flex justify-center gap-1">
          {photos.map((photo, index) => (
            <button
              key={photo.id}
              type="button"
              aria-label={`写真${index + 1}を表示`}
              aria-current={index === current ? 'true' : undefined}
              onClick={() => show(index)}
              className="p-1"
            >
              <span className={`block size-2 rounded-full shadow-sm ${index === current ? 'bg-white' : 'bg-white/50'}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
