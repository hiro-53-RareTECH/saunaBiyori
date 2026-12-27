import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { createRecord, getRecord, updateRecord, type SaunaRecord, type SaunaRecordInput } from '../api/records'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { CloseIcon, DropIcon, HeartIcon, LeafIcon, StarIcon, ThermometerIcon } from '../components/icons'
import { PageLayout } from '../components/PageLayout'
import { PhotoPicker } from '../components/PhotoPicker'
import { usePhotoUploads } from '../components/usePhotoUploads'
import { RatingSlider } from '../components/RatingSlider'
import { RecordNotFound } from '../components/RecordNotFound'
import { TextArea } from '../components/TextArea'
import { TextField } from '../components/TextField'
import { todayInTokyo } from '../lib/date'

const NAME_LIMIT = 100
const FEEDBACK_LIMIT = 500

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

/** 編集時の初期値（保存されている内容） */
function inputOf(record: SaunaRecord): SaunaRecordInput {
  return {
    saunaName: record.saunaName,
    visitDay: record.visitDay,
    photoIds: record.photos.map((photo) => photo.id),
    saunaRoom: record.saunaRoom,
    coldBath: record.coldBath,
    relaxationArea: record.relaxationArea,
    overallScore: record.overallScore,
    favorite: record.favorite,
    feedback: record.feedback ?? '',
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
 * サウナ記録の作成（/records/new）と編集（/records/{id}/edit）。
 * 写真は選んだ時点で S3 へアップロードし、投稿・更新時に photoIds（表示順。先頭がサムネイル）を送る（docs/decisions.md #58）。
 */
export default function RecordForm() {
  const { id: idParam } = useParams()
  if (idParam === undefined) return <RecordFormBody initial={initialInput()} initialPhotos={[]} />
  return <EditRecordForm idParam={idParam} />
}

/** 編集: 保存されている記録を読み込んでからフォームを出す */
function EditRecordForm({ idParam }: { idParam: string }) {
  const id = /^\d+$/.test(idParam) ? Number(idParam) : null
  const query = useQuery({
    queryKey: ['records', id],
    queryFn: () => getRecord(id!),
    enabled: id !== null,
  })
  const close = useClose(id === null ? '/records' : `/records/${id}`)

  if (id !== null && query.data) {
    // 読み込んだ内容をフォームの初期値にする（記録が変わったら作り直す）
    return (
      <RecordFormBody
        key={id}
        recordId={id}
        initial={inputOf(query.data)}
        initialPhotos={query.data.photos}
        photosFetchedAt={query.dataUpdatedAt}
      />
    )
  }

  const header = <FormHeader title="サウナ記録を編集" onClose={close} />
  if (id === null || (query.error instanceof ApiError && query.error.status === 404)) {
    return (
      <PageLayout header={header} width="medium">
        <RecordNotFound />
      </PageLayout>
    )
  }
  return (
    <PageLayout header={header} width="medium">
      {query.isError ? (
        <FormAlert>記録を読み込めませんでした。時間をおいてもう一度お試しください</FormAlert>
      ) : (
        <p role="status" className="text-center text-sm text-muted">
          読み込み中…
        </p>
      )}
    </PageLayout>
  )
}

/**
 * × は前の画面に戻る。URL を直接開いたなど戻る履歴がなければ fallback へ
 * （作成は /records、編集は /records/{id}。docs/screens.md）
 */
function useClose(fallback: string) {
  const navigate = useNavigate()
  const location = useLocation()
  return () => {
    if (location.key !== 'default') navigate(-1)
    else navigate(fallback)
  }
}

function FormHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="grid grid-cols-[2.5rem_1fr_2.5rem] items-center">
      <button
        type="button"
        onClick={onClose}
        aria-label="閉じる"
        className="inline-flex size-10 items-center justify-center rounded-full text-ink hover:bg-primary-soft/50"
      >
        <CloseIcon className="size-5" />
      </button>
      <h1 className="text-center text-base">{title}</h1>
    </div>
  )
}

type BodyProps = {
  recordId?: number
  initial: SaunaRecordInput
  /** 保存済みの写真（編集時）。url は署名付き */
  initialPhotos: SaunaRecord['photos']
  /** initialPhotos を取得した時刻（ミリ秒。署名付きURLの期限切れの判定に使う） */
  photosFetchedAt?: number
}

/** フォーム本体。recordId があれば編集（PUT）、なければ作成（POST） */
function RecordFormBody({ recordId, initial, initialPhotos, photosFetchedAt }: BodyProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isEdit = recordId !== undefined
  const [input, setInput] = useState<SaunaRecordInput>(initial)
  const [errors, setErrors] = useState<Errors>({})
  const close = useClose(isEdit ? `/records/${recordId}` : '/records')
  // 編集中に保存済みの写真の署名付きURLが期限切れになったら、記録を読み直して URL だけ差し替える
  const photos = usePhotoUploads(
    initialPhotos,
    isEdit ? { fetchedAt: photosFetchedAt ?? 0, load: async () => (await getRecord(recordId)).photos } : undefined,
  )

  const save = useMutation({
    mutationFn: (body: SaunaRecordInput) => (isEdit ? updateRecord(recordId, body) : createRecord(body)),
    onSuccess: (record) => {
      queryClient.setQueryData(['records', record.id], record)
      void queryClient.invalidateQueries({ queryKey: ['records', 'list'] })
      // 総記録数（totalCount）が変わるので、マイページを開いたときに取り直す
      if (!isEdit) void queryClient.invalidateQueries({ queryKey: ['profile'] })
      // ブラウザの戻るで送信済みのフォームに戻らないよう、履歴を置き換える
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
    // アップロード中は送信ボタンを押せない。失敗した写真は送らない
    if (photos.uploading) return
    save.mutate({ ...input, photoIds: photos.photoIds })
  }

  // 項目のエラーがない 400 や、400 以外のエラーはフォーム全体に表示する
  const formError =
    save.error && !(save.error instanceof ApiError && save.error.status === 400 && Object.keys(save.error.errors).length > 0)
      ? save.error instanceof ApiError && save.error.status === 400
        ? save.error.message
        : save.error instanceof ApiError && save.error.status === 404
          ? '記録が見つかりません。削除された可能性があります'
          : `${isEdit ? '更新' : '投稿'}できませんでした。時間をおいてもう一度お試しください`
      : undefined

  return (
    <PageLayout
      width="medium"
      header={<FormHeader title={isEdit ? 'サウナ記録を編集' : 'サウナ記録を作成'} onClose={close} />}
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

        <PhotoPicker photos={photos} error={errors.photoIds} />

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

        <Button type="submit" disabled={save.isPending || photos.uploading}>
          {photos.uploading
            ? '写真をアップロード中…'
            : isEdit
              ? save.isPending
                ? '更新中…'
                : '更新する'
              : save.isPending
                ? '投稿中…'
                : '投稿する'}
        </Button>
      </form>
    </PageLayout>
  )
}
