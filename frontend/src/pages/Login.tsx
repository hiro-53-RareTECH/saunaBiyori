import { useMutation } from '@tanstack/react-query'
import { signIn, signOut } from 'aws-amplify/auth'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AppLogo } from '../components/AppLogo'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { PageLayout } from '../components/PageLayout'
import { PasswordField } from '../components/PasswordField'
import { ScreenHeader } from '../components/ScreenHeader'
import { TextField } from '../components/TextField'
import { authErrorMessage } from '../auth/errors'
import { ensureProfile } from '../auth/ensureProfile'

/** 他の画面から渡すお知らせ（例: SignUpConfirm で自動ログインできなかったとき） */
export type LoginLocationState = { notice?: string }

type Result = 'signedIn' | 'confirmSignUp'

export default function Login() {
  const navigate = useNavigate()
  const notice = (useLocation().state as LoginLocationState | null)?.notice
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})

  const login = useMutation({
    mutationFn: async (): Promise<Result> => {
      const { isSignedIn, nextStep } = await signIn({ username: email, password })
      if (nextStep.signInStep === 'CONFIRM_SIGN_UP') return 'confirmSignUp'
      if (!isSignedIn) throw new Error('UnsupportedSignInStep')
      try {
        await ensureProfile()
      } catch (error) {
        // プロフィールがないままログイン状態が残らないようにする
        await signOut().catch(() => undefined)
        throw error
      }
      return 'signedIn'
    },
    onSuccess: (result) => {
      if (result === 'confirmSignUp') {
        navigate(`/signup/confirm?email=${encodeURIComponent(email)}`)
      } else {
        navigate('/records', { replace: true })
      }
    },
  })

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const next = {
      email: email.trim() ? undefined : 'メールアドレスを入力してください',
      password: password ? undefined : 'パスワードを入力してください',
    }
    setErrors(next)
    if (next.email || next.password) return
    login.mutate()
  }

  return (
    <PageLayout header={<ScreenHeader backTo="/" />}>
      <div className="flex flex-col items-center gap-2 text-center">
        <AppLogo size="md" />
        <h1 className="mt-2 text-xl">おかえりなさい</h1>
        <p className="text-xs text-muted">今日のサ活も、忘れないうちに。</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-8 flex flex-col gap-5">
        <FormAlert tone="info">{login.isIdle ? notice : undefined}</FormAlert>
        <FormAlert>{login.isError ? authErrorMessage(login.error) : undefined}</FormAlert>
        <TextField
          label="メールアドレス"
          type="email"
          autoComplete="email"
          placeholder="sauna.taro@example.com"
          error={errors.email}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <PasswordField
          label="パスワード"
          autoComplete="current-password"
          placeholder="8文字以上"
          error={errors.password}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Link to="/password-reset" className="self-end text-xs font-bold text-primary-dark">
          パスワードをお忘れですか？
        </Link>
        <Button type="submit" disabled={login.isPending}>
          {login.isPending ? '送信中…' : 'ログイン'}
        </Button>
      </form>

      <p className="mt-4 text-center text-xs text-muted">
        アカウントをお持ちでない方は
        <Link to="/signup" className="ml-3 font-bold text-primary-dark">
          新規登録
        </Link>
      </p>
    </PageLayout>
  )
}
