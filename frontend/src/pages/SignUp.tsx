import { useMutation } from '@tanstack/react-query'
import { signUp } from 'aws-amplify/auth'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { PageLayout } from '../components/PageLayout'
import { PasswordField } from '../components/PasswordField'
import { ScreenHeader } from '../components/ScreenHeader'
import { TextField } from '../components/TextField'
import { authErrorMessage } from '../auth/errors'
import { validateNewPassword } from '../lib/password'

type Fields = 'username' | 'email' | 'password' | 'passwordConfirm'
type Values = Record<Fields, string>

/** 画面での入力チェック。username は POST /api/profile と同じ 前後の空白を除いて1〜50文字 */
function validate(v: Values): Partial<Record<Fields, string>> {
  const errors: Partial<Record<Fields, string>> = {}
  if (!v.username.trim()) errors.username = 'ユーザー名を入力してください'
  else if (v.username.trim().length > 50) errors.username = 'ユーザー名は50文字以内で入力してください'
  if (!v.email.trim()) errors.email = 'メールアドレスを入力してください'
  const passwordError = validateNewPassword(v.password, { email: v.email, username: v.username })
  if (passwordError) errors.password = passwordError
  if (v.password !== v.passwordConfirm) errors.passwordConfirm = 'パスワードが一致しません'
  return errors
}

export default function SignUp() {
  const navigate = useNavigate()
  const [values, setValues] = useState<Values>({ username: '', email: '', password: '', passwordConfirm: '' })
  const [errors, setErrors] = useState<Partial<Record<Fields, string>>>({})

  const register = useMutation({
    mutationFn: () =>
      signUp({
        // ユーザープールはメールアドレスでサインインする設定なので、username にメールアドレスを渡す
        username: values.email,
        password: values.password,
        options: {
          userAttributes: { email: values.email, preferred_username: values.username },
          // 確認コードの入力後に、そのままログインする（SignUpConfirm の autoSignIn）
          autoSignIn: true,
        },
      }),
    onSuccess: () => navigate(`/signup/confirm?email=${encodeURIComponent(values.email)}`),
  })

  function field(name: Fields) {
    return {
      value: values[name],
      error: errors[name],
      onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value })),
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const next = validate(values)
    setErrors(next)
    if (Object.keys(next).length > 0) return
    register.mutate()
  }

  return (
    <PageLayout header={<ScreenHeader backTo="/" title="新規登録" />}>
      <h1 className="text-xl">はじめまして</h1>
      <p className="mt-1 text-xs text-muted">サウナ日和で、あなたのサ活を記録しましょう</p>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-5">
        <FormAlert>{register.isError ? authErrorMessage(register.error) : undefined}</FormAlert>
        <TextField label="ユーザー名" autoComplete="nickname" placeholder="サウナ太郎" {...field('username')} />
        <TextField
          label="メールアドレス"
          type="email"
          autoComplete="email"
          placeholder="sauna@example.com"
          {...field('email')}
        />
        <PasswordField label="パスワード" autoComplete="new-password" placeholder="8文字以上" {...field('password')} />
        <PasswordField
          label="パスワード（確認用）"
          autoComplete="new-password"
          placeholder="もう一度入力"
          {...field('passwordConfirm')}
        />
        <Button type="submit" disabled={register.isPending}>
          {register.isPending ? '送信中…' : '新規登録'}
        </Button>
      </form>

      <p className="mt-4 text-center text-xs text-muted">
        すでにアカウントをお持ちの方は
        <Link to="/login" className="ml-3 font-bold text-primary-dark">
          ログイン
        </Link>
      </p>
    </PageLayout>
  )
}
