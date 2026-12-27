import { useMutation, useQueryClient } from '@tanstack/react-query'
import { confirmResetPassword, getCurrentUser, signOut } from 'aws-amplify/auth'
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { PageLayout } from '../components/PageLayout'
import { PasswordField } from '../components/PasswordField'
import { ScreenHeader } from '../components/ScreenHeader'
import { TextField } from '../components/TextField'
import { authErrorMessage } from '../auth/errors'
import { requestPasswordReset } from '../auth/requestPasswordReset'
import { validateNewPassword } from '../lib/password'

type Fields = 'code' | 'password' | 'passwordConfirm'
type Values = Record<Fields, string>

function validate(v: Values, email: string): Partial<Record<Fields, string>> {
  const errors: Partial<Record<Fields, string>> = {}
  if (!/^\d{6}$/.test(v.code.trim())) errors.code = '6桁の確認コードを入力してください'
  const passwordError = validateNewPassword(v.password, { email })
  if (passwordError) errors.password = passwordError
  if (v.password !== v.passwordConfirm) errors.passwordConfirm = 'パスワードが一致しません'
  return errors
}

export default function NewPassword() {
  const email = useSearchParams()[0].get('email')
  if (!email) return <Navigate to="/password-reset" replace />
  return <NewPasswordForm email={email} />
}

function NewPasswordForm({ email }: { email: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [values, setValues] = useState<Values>({ code: '', password: '', passwordConfirm: '' })
  const [errors, setErrors] = useState<Partial<Record<Fields, string>>>({})

  const change = useMutation({
    mutationFn: async () => {
      await confirmResetPassword({
        username: email,
        confirmationCode: values.code.trim(),
        newPassword: values.password,
      })
      // ログイン済みで開いた場合はログアウトする。完了画面から /login（GuestOnly）へ戻れるようにし、
      // 新しいパスワードでログインし直してもらう（docs/decisions.md #48）
      const signedIn = await getCurrentUser().then(
        () => true,
        () => false,
      )
      if (signedIn) {
        await signOut().catch(() => undefined)
        queryClient.clear()
      }
    },
    onSuccess: () => navigate('/completed-password', { replace: true }),
  })

  const resend = useMutation({ mutationFn: () => requestPasswordReset(email) })

  function field(name: Fields) {
    return {
      value: values[name],
      error: errors[name],
      onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value })),
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const next = validate(values, email)
    setErrors(next)
    if (Object.keys(next).length > 0) return
    resend.reset()
    change.mutate()
  }

  const error = change.error ?? resend.error

  return (
    <PageLayout header={<ScreenHeader backTo="/password-reset" title="新しいパスワードを設定" />}>
      <div className="flex gap-3 rounded-field bg-accent/15 px-4 py-3 text-xs leading-relaxed text-ink">
        <MailIcon />
        <p>
          {email} に確認コードを送信しました。メールに記載された6桁のコードと、新しいパスワード（8文字以上）を入力してください。メールが見当たらない場合は、迷惑メールフォルダもご確認ください。
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-5">
        <FormAlert>{error ? authErrorMessage(error) : undefined}</FormAlert>
        <div className="flex flex-col gap-3">
          <TextField
            label="確認コード"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
            {...field('code')}
          />
          <p className="text-xs text-muted">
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
                  change.reset()
                  resend.mutate()
                }}
              >
                コードを再送信
              </button>
            )}
          </p>
        </div>
        <PasswordField label="新しいパスワード" autoComplete="new-password" placeholder="8文字以上" {...field('password')} />
        <PasswordField
          label="新しいパスワード（確認用）"
          autoComplete="new-password"
          placeholder="もう一度入力"
          {...field('passwordConfirm')}
        />
        <Button type="submit" className="mt-2" disabled={change.isPending}>
          {change.isPending ? '送信中…' : 'パスワードを変更する'}
        </Button>
      </form>
    </PageLayout>
  )
}

function MailIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
      className="mt-0.5 shrink-0 text-accent"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  )
}
