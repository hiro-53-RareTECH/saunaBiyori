import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ApiError } from '../api/client'
import { createRecord, type SaunaRecordInput } from '../api/records'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { CameraIcon, CloseIcon, DropIcon, HeartIcon, LeafIcon, PlusIcon, StarIcon, ThermometerIcon } from '../components/icons'
import { PageLayout } from '../components/PageLayout'
import { RatingSlider } from '../components/RatingSlider'
import { TextArea } from '../components/TextArea'
import { TextField } from '../components/TextField'
import { todayInTokyo } from '../lib/date'

const NAME_LIMIT = 100
const FEEDBACK_LIMIT = 500
const MAX_PHOTOS = 5

type Errors = Partial<Record<keyof SaunaRecordInput, string>>

function initialInput(): SaunaRecordInput {
  return {
    saunaName: '',
    visitDay: todayInTokyo(),
    photoIds: [],
    saunaRoom: 3,
    coldBath: 3,
    relaxationArea: 3,
    overallScore: 3,
    favorite: false,
    feedback: '',
  }
}

/** 画面での入力チェック。最終的な判定は API の 400（errors）で行う */
function validate(input: SaunaRecordInput): Errors {
  const errors: Errors = {}
  if (input.saunaName.trim() === '') errors.saunaName = '施設名を入力してください'
  else if (input.saunaName.length > NAME_LIMIT) errors.saunaName = `施設名は${NAME_LIMIT}文字以内で入力してください`
  if (input.visitDay === '') errors.visitDay = '訪問日を入力してください'
  else if (input.visitDay > todayInTokyo()) errors.visitDay = '未来の日付は選べません'
  if (input.feedback.length > FEEDBACK_LIMIT) errors.feedback = `感想は${FEEDBACK_LIMIT}文字以内で入力してください`
  return errors
}

/**
 * サウナ記録の作成（/records/new）。編集（/records/{id}/edit）は 2章の編集で追加する。
 * 写真の追加は 3章で作る。それまでは写真欄を表示だけする。
 */
export default function RecordForm() {
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [input, setInput] = useState<SaunaRecordInput>(initialInput)
  const [errors, setErrors] = useState<Errors>({})

  const create = useMutation({
    mutationFn: createRecord,
    onSuccess: (record) => {
      queryClient.setQueryData(['records', record.id], record)
      // ブラウザの戻るで投稿済みのフォームに戻らないよう、履歴を置き換える
      navigate(`/records/${record.id}`, { replace: true })
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 400) setErrors(error.errors)
    },
  })

  function update<K extends keyof SaunaRecordInput>(key: K, value: SaunaRecordInput[K]) {
    setInput((prev) => ({ ...prev, [key]: value }))
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const found = validate(input)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    create.mutate(input)
  }

  // × は前の画面に戻る。URL を直接開いたなど戻る履歴がなければ一覧へ（docs/screens.md）
  function close() {
    if (location.key !== 'default') navigate(-1)
    else navigate('/records')
  }

  // 項目のエラーがない 400 や、400 以外のエラーはフォーム全体に表示する
  const formError =
    create.error && !(create.error instanceof ApiError && create.error.status === 400 && Object.keys(create.error.errors).length > 0)
      ? create.error instanceof ApiError && create.error.status === 400
        ? create.error.message
        : '投稿できませんでした。時間をおいてもう一度お試しください'
      : undefined

  return (
    <PageLayout
      header={
        <div className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center">
          <button
            type="button"
            onClick={close}
            aria-label="閉じる"
            className="inline-flex size-10 items-center justify-center rounded-full text-ink hover:bg-primary-soft/50"
          >
            <CloseIcon className="size-5" />
          </button>
          <h1 className="text-center text-base">サウナ記録を作成</h1>
        </div>
      }
    >
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
        <FormAlert>{formError}</FormAlert>

        <TextField
          label="サウナ施設名"
          value={input.saunaName}
          onChange={(e) => update('saunaName', e.target.value)}
          placeholder="例：森のサウナ湯屋"
          error={errors.saunaName}
        />

        <TextField
          label="訪問日"
          type="date"
          value={input.visitDay}
          max={todayInTokyo()}
          onChange={(e) => update('visitDay', e.target.value)}
          error={errors.visitDay}
        />

        <PhotoSlots error={errors.photoIds} />

        <div className="flex flex-col gap-5">
          <RatingSlider
            label="サウナ室評価"
            icon={<ThermometerIcon />}
            value={input.saunaRoom}
            onChange={(v) => update('saunaRoom', v)}
            error={errors.saunaRoom}
          />
          <RatingSlider
            label="水風呂評価"
            icon={<DropIcon />}
            value={input.coldBath}
            onChange={(v) => update('coldBath', v)}
            error={errors.coldBath}
          />
          <RatingSlider
            label="休憩スペース評価"
            icon={<LeafIcon />}
            value={input.relaxationArea}
            onChange={(v) => update('relaxationArea', v)}
            error={errors.relaxationArea}
          />
          <div className="rounded-card bg-primary-soft/50 p-4">
            <RatingSlider
              label="総合評価"
              icon={<StarIcon />}
              value={input.overallScore}
              onChange={(v) => update('overallScore', v)}
              emphasis
              error={errors.overallScore}
            />
          </div>
        </div>

        <button
          type="button"
          aria-pressed={input.favorite}
          onClick={() => update('favorite', !input.favorite)}
          className="flex items-center justify-between rounded-card bg-surface px-4 py-4 text-sm font-bold text-ink shadow-card"
        >
          <span className="flex items-center gap-3">
            <HeartIcon className="text-primary-dark" />
            お気に入りに登録
          </span>
          <HeartIcon filled={input.favorite} className="size-5 text-primary" />
        </button>

        <TextArea
          label={`感想（最大${FEEDBACK_LIMIT}文字）`}
          value={input.feedback}
          limit={FEEDBACK_LIMIT}
          onChange={(e) => update('feedback', e.target.value)}
          placeholder="サウナの感想を書きましょう"
          error={errors.feedback}
        />

        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? '投稿中…' : '投稿する'}
        </Button>
      </form>
    </PageLayout>
  )
}

/** 写真欄。写真の追加は 3章で作るため、枠を表示するだけで押しても何も起きない */
function PhotoSlots({ error }: { error?: string }) {
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby="photo-note">
      <legend className="mb-2 text-xs font-bold text-ink">写真（最大{MAX_PHOTOS}枚）</legend>
      <div className="grid grid-cols-3 gap-2">
        <div className="relative flex aspect-square flex-col items-center justify-center gap-1 rounded-field border border-dashed border-line bg-surface text-muted">
          <span className="absolute top-1.5 left-1.5 rounded-full bg-primary px-2 py-0.5 text-[9px] font-bold text-white">サムネイル</span>
          <CameraIcon className="size-5" />
        </div>
        {Array.from({ length: MAX_PHOTOS - 1 }, (_, i) => (
          <button
            key={i}
            type="button"
            disabled
            aria-label="写真を追加（準備中）"
            className="flex aspect-square cursor-not-allowed items-center justify-center rounded-field border border-dashed border-line text-muted/60"
          >
            <PlusIcon className="size-5" />
          </button>
        ))}
      </div>
      <p id="photo-note" className="text-[11px] leading-relaxed text-muted">
        写真の追加は準備中です。1枚10MBまで／jpg・jpeg・png形式。1枚目がサムネイルになります。
      </p>
      {error && <p className="text-xs text-danger">{error}</p>}
    </fieldset>
  )
}
