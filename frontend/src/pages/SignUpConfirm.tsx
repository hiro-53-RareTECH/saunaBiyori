import { useMutation } from '@tanstack/react-query'
import { autoSignIn, confirmSignUp, resendSignUpCode } from 'aws-amplify/auth'
import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { PageLayout } from '../components/PageLayout'
import { ScreenHeader } from '../components/ScreenHeader'
import { TextField } from '../components/TextField'
import { authErrorMessage } from '../auth/errors'
import { ensureProfile } from '../auth/ensureProfile'
import type { LoginLocationState } from './Login'

type Result = 'signedIn' | 'needsLogin'

export default function SignUpConfirm() {
  const navigate = useNavigate()
  const email = useSearchParams()[0].get('email') ?? ''
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState<string>()

  const confirm = useMutation({
    mutationFn: async (): Promise<Result> => {
      const { nextStep } = await confirmSignUp({ username: email, confirmationCode: code.trim() })
      // SignUp から続けて操作した場合だけ自動ログインできる（Login から来た・途中でリロードした場合はできない）
      if (nextStep.signUpStep !== 'COMPLETE_AUTO_SIGN_IN') return 'needsLogin'
      const { isSignedIn } = await autoSignIn()
      if (!isSignedIn) return 'needsLogin'
      await ensureProfile()
      return 'signedIn'
    },
    onSuccess: (result) => {
      if (result === 'signedIn') {
        navigate('/records', { replace: true })
      } else {
        const state: LoginLocationState = { notice: '登録が完了しました。ログインしてください' }
        navigate('/login', { replace: true, state })
      }
    },
  })

  const resend = useMutation({ mutationFn: () => resendSignUpCode({ username: email }) })

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const error = /^\d{6}$/.test(code.trim()) ? undefined : '6桁の確認コードを入力してください'
    setCodeError(error)
    if (error) return
    resend.reset()
    confirm.mutate()
  }

  const error = confirm.error ?? resend.error

  return (
    <PageLayout header={<ScreenHeader backTo="/signup" title="メールアドレスの確認" />}>
      <h1 className="text-xl">あと少しで登録完了です</h1>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        {email} に確認コードを送信しました。メールに記載された6桁のコードを入力してください。メールが見当たらない場合は、迷惑メールフォルダもご確認ください。
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-3">
        <FormAlert>{error ? authErrorMessage(error) : undefined}</FormAlert>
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
        <p className="text-xs text-muted">コードの有効期限は24時間です。</p>
        <Button type="submit" className="mt-3" disabled={confirm.isPending}>
          {confirm.isPending ? '送信中…' : '確認して登録を完了'}
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-muted">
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
    </PageLayout>
  )
}
