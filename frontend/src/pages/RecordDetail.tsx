import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { getRecord } from '../api/records'
import { BackButton } from '../components/BackButton'
import { FormAlert } from '../components/FormAlert'
import { DropIcon, HeartIcon, LeafIcon, PencilIcon, StarIcon, ThermometerIcon, TrashIcon } from '../components/icons'
import { PageLayout } from '../components/PageLayout'
import { PhotoPlaceholder } from '../components/PhotoPlaceholder'
import { formatVisitDay } from '../lib/date'

/**
 * サウナ記録の閲覧（/records/{id}）。
 * 写真は 3章、編集・削除は 2章の編集・削除、お気に入りの切り替えは 2章のお気に入りで有効にする。
 * それまでは編集・削除ボタンを無効にし、ハートは保存されている状態を表示するだけにする。
 */
export default function RecordDetail() {
  const { id: idParam = '' } = useParams()
  const id = /^\d+$/.test(idParam) ? Number(idParam) : null

  const query = useQuery({
    queryKey: ['records', id],
    queryFn: () => getRecord(id!),
    enabled: id !== null,
  })

  if (id === null || (query.error instanceof ApiError && query.error.status === 404)) {
    return (
      <PageLayout header={<BackButton to="/records" />}>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <h1 className="text-xl">記録が見つかりません</h1>
          <Link to="/records" className="text-sm font-bold text-primary-dark">
            一覧へ戻る
          </Link>
        </div>
      </PageLayout>
    )
  }

  if (query.isError) {
    return (
      <PageLayout header={<BackButton to="/records" />}>
        <FormAlert>記録を読み込めませんでした。時間をおいてもう一度お試しください</FormAlert>
      </PageLayout>
    )
  }

  if (!query.data) {
    return (
      <PageLayout header={<BackButton to="/records" />}>
        <p role="status" className="text-center text-sm text-muted">
          読み込み中…
        </p>
      </PageLayout>
    )
  }

  const record = query.data

  return (
    <PageLayout>
      {/* 写真の枠（写真は 3章。それまでは常にプレースホルダー） */}
      <div className="relative -mx-6 -mt-6">
        <PhotoPlaceholder className="h-72 w-full" />
        <div className="absolute top-6 left-6">
          <BackButton to="/records" />
        </div>
        <span
          role="img"
          aria-label={record.favorite ? 'お気に入り登録済み' : 'お気に入り未登録'}
          className="absolute top-6 right-6 inline-flex size-10 items-center justify-center rounded-full bg-surface text-primary shadow-card"
        >
          <HeartIcon filled={record.favorite} className="size-5" />
        </span>
      </div>

      <div className="relative -mx-6 -mt-6 flex flex-col gap-6 rounded-t-card bg-cream px-6 pt-6">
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

        {/* 編集・削除は 2章の「編集と削除」で有効にする */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled
            className="flex items-center justify-center gap-2 rounded-full border border-primary bg-surface py-3 text-sm font-bold text-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PencilIcon />
            編集する
          </button>
          <button
            type="button"
            disabled
            className="flex items-center justify-center gap-2 rounded-full border border-danger bg-surface py-3 text-sm font-bold text-danger disabled:cursor-not-allowed disabled:opacity-50"
          >
            <TrashIcon />
            削除する
          </button>
        </div>
      </div>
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
