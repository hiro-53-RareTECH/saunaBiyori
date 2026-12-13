import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchUserAttributes, signOut } from 'aws-amplify/auth'
import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../api/client'
import { PHOTO_TYPES } from '../api/photos'
import {
  MAX_PROFILE_IMAGE_SIZE,
  deleteProfileImage,
  getProfile,
  updateProfile,
  uploadProfileImage,
  type Profile,
} from '../api/profile'
import { Button } from '../components/Button'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { FormAlert } from '../components/FormAlert'
import { CalendarIcon, CameraIcon, LogoutIcon } from '../components/icons'
import { PageLayout } from '../components/PageLayout'
import { PasswordField } from '../components/PasswordField'
import { PhotoImage } from '../components/PhotoImage'
import { ScreenHeader } from '../components/ScreenHeader'
import { TextField } from '../components/TextField'
import { useRefetchOnPhotoError } from '../components/useRefetchOnPhotoError'

/** 画面での入力チェック。API と同じく前後の空白を除いて 1〜50文字 */
function validateUsername(username: string): string | undefined {
  const trimmed = username.trim()
  if (!trimmed) return 'ユーザー名を入力してください'
  if (trimmed.length > 50) return 'ユーザー名は50文字以内で入力してください'
  return undefined
}

/** 画面での画像の確認。API と同じく jpg・png、5MB 以下（だめなら送らない） */
function validateImage(file: File): string | undefined {
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) return 'jpg・png形式の画像を選んでください'
  if (file.size > MAX_PROFILE_IMAGE_SIZE) return '5MB以下の画像を選んでください'
  return undefined
}

/**
 * マイページ（/mypage）。プロフィールの表示・編集、プロフィール画像、総記録数、ログアウト。
 * メールアドレス・パスワードの変更（4-3）は表示だけ（docs/screens.md 画面共通の振る舞い）。
 */
export default function MyPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const profile = useQuery({ queryKey: ['profile'], queryFn: getProfile })
  // メールアドレスはアクセストークンに入っていないので Cognito から取る
  const attributes = useQuery({ queryKey: ['userAttributes'], queryFn: () => fetchUserAttributes() })
  const onImageError = useRefetchOnPhotoError(profile)

  // 画像は選んだらすぐアップロードして設定する。アップロード中はプロフィールを保存できない（docs/screens.md）
  const upload = useMutation({
    mutationFn: (file: File) => uploadProfileImage(file),
    onSuccess: ({ profileImageUrl }) => {
      queryClient.setQueryData<Profile>(['profile'], (old) => old && { ...old, profileImageUrl })
    },
  })

  const logout = useMutation({
    mutationFn: () => signOut(),
    onSuccess: () => {
      // 別のアカウントでログインしたとき、前のアカウントのデータを表示しないよう先にキャッシュを消す
      queryClient.clear()
      navigate('/', { replace: true })
    },
  })

  return (
    <PageLayout header={<ScreenHeader backTo="/records" title="マイページ" />}>
      <h1 className="sr-only">マイページ</h1>
      <div className="flex flex-col gap-6">
        {profile.isError ? (
          <FormAlert>プロフィールを読み込めませんでした。時間をおいてもう一度お試しください</FormAlert>
        ) : !profile.data ? (
          <p className="py-10 text-center text-sm text-muted">読み込み中…</p>
        ) : (
          <>
            <ProfileCard
              profile={profile.data}
              email={attributes.data?.email}
              upload={upload}
              onImageError={onImageError}
            />
            <TotalCount count={profile.data.totalCount} />
            <ProfileForm profile={profile.data} email={attributes.data?.email ?? ''} uploading={upload.isPending} />
          </>
        )}

        <PasswordSection />

        <div className="flex flex-col gap-2">
          {logout.isError && <FormAlert>ログアウトできませんでした。時間をおいてもう一度お試しください</FormAlert>}
          <button
            type="button"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
            className="font-heading flex w-full items-center justify-center gap-2 rounded-field border border-danger bg-transparent px-6 py-2 text-sm font-bold text-danger transition hover:bg-danger-soft/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <LogoutIcon className="size-4" />
            ログアウト
          </button>
        </div>
      </div>
    </PageLayout>
  )
}

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-card bg-surface p-5 shadow-card ${className}`}>{children}</section>
}

type UploadMutation = {
  mutate: (file: File) => void
  reset: () => void
  isPending: boolean
  isError: boolean
}

function ProfileCard({
  profile,
  email,
  upload,
  onImageError,
}: {
  profile: Profile
  email?: string
  upload: UploadMutation
  onImageError: () => void
}) {
  const queryClient = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [fileError, setFileError] = useState<string>()
  const [confirming, setConfirming] = useState(false)

  const remove = useMutation({
    mutationFn: () => deleteProfileImage(),
    onSuccess: () => {
      queryClient.setQueryData<Profile>(['profile'], (old) => old && { ...old, profileImageUrl: null })
      setConfirming(false)
    },
  })

  function openPicker() {
    if (!upload.isPending) inputRef.current?.click()
  }

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // 同じファイルをもう一度選んでも change が起きるように空にする
    e.target.value = ''
    if (!file) return
    upload.reset()
    const message = validateImage(file)
    setFileError(message)
    if (!message) upload.mutate(file)
  }

  function cancelDelete() {
    setConfirming(false)
    remove.reset()
  }

  const hasImage = profile.profileImageUrl !== null

  return (
    <Card>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={openPicker}
          disabled={upload.isPending}
          aria-label="プロフィール画像を変更"
          aria-busy={upload.isPending}
          className="relative shrink-0 rounded-full"
        >
          {profile.profileImageUrl ? (
            <PhotoImage
              src={profile.profileImageUrl}
              alt="プロフィール画像"
              className="size-16 rounded-full"
              onError={onImageError}
            />
          ) : (
            <div
              aria-hidden="true"
              className="font-heading flex size-16 items-center justify-center rounded-full bg-primary-soft text-2xl font-bold text-primary-dark"
            >
              {Array.from(profile.username)[0]}
            </div>
          )}
          {upload.isPending && (
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-surface/70">
              <span className="size-5 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
              <span className="sr-only">アップロード中</span>
            </span>
          )}
          <span className="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full bg-primary text-white">
            <CameraIcon className="size-3.5" />
          </span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png"
          className="hidden"
          data-testid="profile-image-input"
          onChange={onFileChange}
        />
        <div className="min-w-0">
          <p className="font-heading truncate text-base font-bold">{profile.username}</p>
          <p className="truncate text-xs text-muted">{email}</p>
          <div className="mt-2 flex gap-3 text-xs font-bold">
            <button type="button" onClick={openPicker} disabled={upload.isPending} className="text-primary-dark disabled:opacity-50">
              画像を変更
            </button>
            {hasImage && (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                disabled={upload.isPending}
                className="text-muted disabled:opacity-50"
              >
                画像を削除
              </button>
            )}
          </div>
        </div>
      </div>
      <p className="mt-4 text-[11px] text-muted">jpg・png形式、5MBまで</p>
      {fileError && (
        <div className="mt-2">
          <FormAlert>{fileError}</FormAlert>
        </div>
      )}
      {upload.isError && (
        <div className="mt-2">
          <FormAlert>画像を設定できませんでした。時間をおいてもう一度お試しください</FormAlert>
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title="画像を削除しますか？"
        description="プロフィール画像を削除し、ユーザー名の頭文字の表示に戻します。"
        onConfirm={() => remove.mutate()}
        onCancel={cancelDelete}
        pending={remove.isPending}
        error={remove.isError ? '削除できませんでした。時間をおいてもう一度お試しください' : undefined}
      />
    </Card>
  )
}

function TotalCount({ count }: { count: number }) {
  return (
    <section aria-label="総記録数" className="flex items-center gap-4 rounded-card bg-primary-soft/40 px-5 py-5">
      <CalendarIcon className="size-6 text-primary-dark" />
      <div>
        <p className="font-heading text-xl font-bold text-primary-dark">
          {count}
          <span className="ml-0.5 text-xs">回</span>
        </p>
        <p className="text-xs text-muted">これまでのサ活記録</p>
      </div>
    </section>
  )
}

function ProfileForm({ profile, email, uploading }: { profile: Profile; email: string; uploading: boolean }) {
  const queryClient = useQueryClient()
  const [username, setUsername] = useState(profile.username)
  const [error, setError] = useState<string>()

  const save = useMutation({
    mutationFn: (value: string) => updateProfile(value),
    onSuccess: (updated) => {
      // PUT のレスポンスに totalCount はないので、取得済みのプロフィールに上書きする
      queryClient.setQueryData<Profile>(['profile'], (old) => old && { ...old, ...updated })
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 400) setError(e.errors.username)
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const message = validateUsername(username)
    setError(message)
    if (message) return
    save.mutate(username.trim())
  }

  const serverError = save.isError && !(save.error instanceof ApiError && save.error.status === 400)

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-sm font-bold">プロフィール編集</h2>
      <Card>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <TextField
            label="ユーザー名"
            value={username}
            error={error}
            onChange={(e) => {
              setUsername(e.target.value)
              save.reset()
            }}
          />
          <div className="flex flex-col gap-2">
            {/* 変更は 4-3 で作る。今は表示だけ */}
            <TextField label="メールアドレス" type="email" value={email} readOnly />
            <p className="text-[11px] text-muted">変更すると、新しいメールアドレスに確認コードが届きます。</p>
          </div>
          {serverError && <FormAlert>保存できませんでした。時間をおいてもう一度お試しください</FormAlert>}
          {save.isSuccess && <FormAlert tone="info">プロフィールを保存しました</FormAlert>}
          <Button type="submit" variant="secondary" disabled={save.isPending || uploading}>
            プロフィールを保存
          </Button>
        </form>
      </Card>
    </section>
  )
}

/** パスワード変更は 4-3 で作る。今は表示だけ（押せない） */
function PasswordSection() {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-sm font-bold">パスワード変更</h2>
      <Card>
        <div className="flex flex-col gap-4">
          <PasswordField label="現在のパスワード" placeholder="現在のパスワード" disabled />
          <PasswordField label="新しいパスワード" placeholder="8文字以上" disabled />
          <PasswordField label="新しいパスワード（確認用）" placeholder="もう一度入力" disabled />
          <Button disabled>パスワードを変更する</Button>
        </div>
      </Card>
    </section>
  )
}
