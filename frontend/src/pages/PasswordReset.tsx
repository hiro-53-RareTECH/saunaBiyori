import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../components/Button'
import { FormAlert } from '../components/FormAlert'
import { PageLayout } from '../components/PageLayout'
import { ScreenHeader } from '../components/ScreenHeader'
import { TextField } from '../components/TextField'
import { authErrorMessage } from '../auth/errors'
import { requestPasswordReset } from '../auth/requestPasswordReset'

export default function PasswordReset() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string>()

  const send = useMutation({
    mutationFn: (address: string) => requestPasswordReset(address),
    onSuccess: (_, address) => navigate(`/new-password?email=${encodeURIComponent(address)}`),
  })

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const address = email.trim()
    const error = address ? undefined : 'メールアドレスを入力してください'
    setEmailError(error)
    if (error) return
    send.mutate(address)
  }

  return (
    <PageLayout header={<ScreenHeader backTo="/login" title="パスワードの再設定" />}>
      <h1 className="text-xl">パスワードをお忘れの方</h1>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        ご登録のメールアドレスを入力してください。パスワード再設定用の確認コード（6桁）をお送りします。
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-5">
        <FormAlert>{send.isError ? authErrorMessage(send.error) : undefined}</FormAlert>
        <TextField
          label="メールアドレス"
          type="email"
          autoComplete="email"
          placeholder="sauna@example.com"
          value={email}
          error={emailError}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button type="submit" disabled={send.isPending}>
          {send.isPending ? '送信中…' : '確認コードを送信'}
        </Button>
      </form>
    </PageLayout>
  )
}
