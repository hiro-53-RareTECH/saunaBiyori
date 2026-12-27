import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  confirmUserAttribute,
  fetchUserAttributes,
  sendUserAttributeVerificationCode,
  signOut,
  updatePassword,
  updateUserAttributes,
} from 'aws-amplify/auth'
import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../api/client'
import { authErrorMessage } from '../auth/errors'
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
import { validateNewPassword } from '../lib/password'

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
 * マイページ（/mypage）。プロフィールの表示・編集、プロフィール画像、総記録数、
 * メールアドレス変更（確認コード）、パスワード変更、ログアウト（docs/decisions.md #63）。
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
    <PageLayout header={<ScreenHeader backTo="/records" title="マイページ" />} width="medium">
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

        <PasswordSection email={attributes.data?.email} username={profile.data?.username} />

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

/** メールアドレスの形式の簡単な確認（細かい確認は Cognito に任せる） */
function validateEmail(email: string): string | undefined {
  if (!email) return 'メールアドレスを入力してください'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'メールアドレスの形式が正しくありません'
  return undefined
}

/**
 * ユーザー名とメールアドレスの編集。
 * メールアドレスが変わっていたら updateUserAttributes を呼び、確認コードの欄を出す。
 * ユーザープールは「確認まで元のメールアドレスを有効にする」設定なので、確認が終わるまで表示は元のまま。
 */
function ProfileForm({ profile, email, uploading }: { profile: Profile; email: string; uploading: boolean }) {
  const queryClient = useQueryClient()
  const [username, setUsername] = useState(profile.username)
  const [error, setError] = useState<string>()
  // 触るまでは Cognito のメールアドレスを表示する（読み込みが後から終わっても反映されるように）
  const [emailInput, setEmailInput] = useState<string>()
  const emailValue = emailInput ?? email
  const [emailError, setEmailError] = useState<string>()
  // 確認コードを送った新しいメールアドレス。あるあいだ確認コードの欄を出す
  const [pendingEmail, setPendingEmail] = useState<string>()
  const [emailVerified, setEmailVerified] = useState(false)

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

  const changeEmail = useMutation({
    mutationFn: (newEmail: string) => updateUserAttributes({ userAttributes: { email: newEmail } }),
    onSuccess: (_, newEmail) => setPendingEmail(newEmail),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const message = validateUsername(username)
    const trimmedEmail = emailValue.trim()
    const emailChanged = trimmedEmail !== email
    const emailMessage = emailChanged ? validateEmail(trimmedEmail) : undefined
    setError(message)
    setEmailError(emailMessage)
    if (message || emailMessage) return
    save.mutate(username.trim())
    changeEmail.reset()
    setEmailVerified(false)
    if (emailChanged) changeEmail.mutate(trimmedEmail)
  }

  function onVerified() {
    setPendingEmail(undefined)
    setEmailInput(undefined)
    changeEmail.reset()
    setEmailVerified(true)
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
            <TextField
              label="メールアドレス"
              type="email"
              autoComplete="email"
              value={emailValue}
              error={emailError}
              onChange={(e) => {
                setEmailInput(e.target.value)
                changeEmail.reset()
              }}
            />
            <p className="text-[11px] text-muted">変更すると、新しいメールアドレスに確認コードが届きます。</p>
          </div>
          {serverError && <FormAlert>保存できませんでした。時間をおいてもう一度お試しください</FormAlert>}
          {changeEmail.isError && <FormAlert>{authErrorMessage(changeEmail.error)}</FormAlert>}
          {save.isSuccess && <FormAlert tone="info">プロフィールを保存しました</FormAlert>}
          <Button type="submit" variant="secondary" disabled={save.isPending || changeEmail.isPending || uploading}>
            プロフィールを保存
          </Button>
        </form>
        {pendingEmail && <EmailVerification email={pendingEmail} onVerified={onVerified} />}
        {emailVerified && (
          <div className="mt-4">
            <FormAlert tone="info">メールアドレスを変更しました</FormAlert>
          </div>
        )}
      </Card>
    </section>
  )
}

function EmailVerification({ email, onVerified }: { email: string; onVerified: () => void }) {
  const queryClient = useQueryClient()
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState<string>()

  const confirm = useMutation({
    mutationFn: (confirmationCode: string) => confirmUserAttribute({ userAttributeKey: 'email', confirmationCode }),
    onSuccess: async () => {
      // 確認が終わると Cognito のメールアドレスが新しいものになるので取り直す
      await queryClient.invalidateQueries({ queryKey: ['userAttributes'] })
      onVerified()
    },
  })
  const resend = useMutation({ mutationFn: () => sendUserAttributeVerificationCode({ userAttributeKey: 'email' }) })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = code.trim()
    const message = trimmed ? undefined : '確認コードを入力してください'
    setCodeError(message)
    if (message) return
    resend.reset()
    confirm.mutate(trimmed)
  }

  const authError = confirm.error ?? resend.error

  return (
    <form onSubmit={onSubmit} noValidate aria-label="メールアドレスの確認" className="mt-5 flex flex-col gap-3 border-t border-line pt-5">
      <p className="text-xs">
        {email} に確認コードを送信しました。メールに記載された6桁のコードを入力してください。確認が終わるまでは、元のメールアドレスのままです。
      </p>
      <FormAlert>{authError ? authErrorMessage(authError) : undefined}</FormAlert>
      <TextField
        label="確認コード"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="123456"
        value={code}
        error={codeError}
        onChange={(e) => setCode(e.target.value)}
      />
      <Button type="submit" disabled={confirm.isPending}>
        メールアドレスを確認する
      </Button>
      <p className="text-center text-xs text-muted">
        コードが届かない場合は
        {resend.isSuccess ? (
          <span role="status" className="ml-3 font-bold text-primary-dark">
            再送信しました
          </span>
        ) : (
          <button
            type="button"
            className="ml-3 font-bold text-primary-dark disabled:opacity-50"
            disabled={resend.isPending}
            onClick={() => {
              confirm.reset()
              resend.mutate()
            }}
          >
            コードを再送信
          </button>
        )}
      </p>
    </form>
  )
}

type PasswordValues = { oldPassword: string; newPassword: string; newPasswordConfirm: string }
const emptyPasswords: PasswordValues = { oldPassword: '', newPassword: '', newPasswordConfirm: '' }

function validatePasswords(
  v: PasswordValues,
  context: { email?: string; username?: string },
): Partial<Record<keyof PasswordValues, string>> {
  const errors: Partial<Record<keyof PasswordValues, string>> = {}
  if (!v.oldPassword) errors.oldPassword = '現在のパスワードを入力してください'
  const newPasswordError = validateNewPassword(v.newPassword, context)
  if (newPasswordError) errors.newPassword = newPasswordError
  if (v.newPassword !== v.newPasswordConfirm) errors.newPasswordConfirm = 'パスワードが一致しません'
  return errors
}

function PasswordSection({ email, username }: { email?: string; username?: string }) {
  const [values, setValues] = useState(emptyPasswords)
  const [errors, setErrors] = useState<ReturnType<typeof validatePasswords>>({})

  const change = useMutation({
    mutationFn: (v: PasswordValues) => updatePassword({ oldPassword: v.oldPassword, newPassword: v.newPassword }),
    onSuccess: () => setValues(emptyPasswords),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const next = validatePasswords(values, { email, username })
    setErrors(next)
    if (Object.keys(next).length > 0) return
    change.mutate(values)
  }

  function field(name: keyof PasswordValues) {
    return {
      value: values[name],
      error: errors[name],
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        setValues((v) => ({ ...v, [name]: e.target.value }))
        change.reset()
      },
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-sm font-bold">パスワード変更</h2>
      <Card>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <PasswordField label="現在のパスワード" autoComplete="current-password" placeholder="現在のパスワード" {...field('oldPassword')} />
          <PasswordField label="新しいパスワード" autoComplete="new-password" placeholder="8文字以上" {...field('newPassword')} />
          <PasswordField
            label="新しいパスワード（確認用）"
            autoComplete="new-password"
            placeholder="もう一度入力"
            {...field('newPasswordConfirm')}
          />
          {change.isError && (
            <FormAlert>
              {authErrorMessage(change.error, { NotAuthorizedException: '現在のパスワードが違います' })}
            </FormAlert>
          )}
          {change.isSuccess && <FormAlert tone="info">パスワードを変更しました</FormAlert>}
          <Button type="submit" disabled={change.isPending}>
            パスワードを変更する
          </Button>
        </form>
      </Card>
    </section>
  )
}
