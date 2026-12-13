import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { autoSignIn, confirmSignUp, getCurrentUser, resendSignUpCode } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureProfile } from '../auth/ensureProfile'
import { cognitoError, renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')
vi.mock('../auth/ensureProfile')

const path = '/signup/confirm?email=taro%40example.com'

async function submitCode(code = '123456') {
  await userEvent.type(screen.getByLabelText('確認コード'), code)
  await userEvent.click(screen.getByRole('button', { name: '確認して登録を完了' }))
}

describe('SignUpConfirm', () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error('UserUnAuthenticatedException'))
    vi.mocked(ensureProfile).mockResolvedValue({ id: 1, username: '太郎', profileImageUrl: null, totalCount: 0 })
  })

  it('クエリのメールアドレスを表示する', () => {
    renderRoute(path)
    expect(screen.getByText(/taro@example\.com に確認コードを送信しました/)).toBeInTheDocument()
  })

  it('確認に成功したら自動ログインし、ensureProfile() を呼んで /records へ移動する', async () => {
    vi.mocked(confirmSignUp).mockResolvedValue({
      isSignUpComplete: true,
      nextStep: { signUpStep: 'COMPLETE_AUTO_SIGN_IN' },
    })
    vi.mocked(autoSignIn).mockImplementation(async () => {
      vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
      return { isSignedIn: true, nextStep: { signInStep: 'DONE' } }
    })
    const { router } = renderRoute(path)
    await submitCode()

    expect(await screen.findByRole('heading', { name: 'サウナ記録一覧（準備中）' })).toBeInTheDocument()
    expect(confirmSignUp).toHaveBeenCalledWith({ username: 'taro@example.com', confirmationCode: '123456' })
    expect(ensureProfile).toHaveBeenCalledOnce()
    expect(router.state.location.pathname).toBe('/records')
  })

  it('自動ログインできないときは /login へ移動して案内を表示する', async () => {
    vi.mocked(confirmSignUp).mockResolvedValue({ isSignUpComplete: true, nextStep: { signUpStep: 'DONE' } })
    const { router } = renderRoute(path)
    await submitCode()

    expect(await screen.findByRole('status')).toHaveTextContent('登録が完了しました。ログインしてください')
    expect(router.state.location.pathname).toBe('/login')
    expect(autoSignIn).not.toHaveBeenCalled()
  })

  it('6桁の数字でなければ confirmSignUp を呼ばない', async () => {
    renderRoute(path)
    await submitCode('12ab')

    expect(screen.getByLabelText('確認コード')).toHaveAccessibleDescription('6桁の確認コードを入力してください')
    expect(confirmSignUp).not.toHaveBeenCalled()
  })

  it.each([
    ['CodeMismatchException', '確認コードが正しくありません'],
    ['ExpiredCodeException', '確認コードの有効期限が切れています。コードを再送信してください'],
  ])('%s のときは「%s」を表示する', async (name, message) => {
    vi.mocked(confirmSignUp).mockRejectedValue(cognitoError(name))
    renderRoute(path)
    await submitCode()

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('コードを再送信すると「再送信しました」に変わる', async () => {
    vi.mocked(resendSignUpCode).mockResolvedValue({})
    renderRoute(path)
    await userEvent.click(screen.getByRole('button', { name: 'コードを再送信' }))

    expect(await screen.findByRole('status')).toHaveTextContent('再送信しました')
    expect(resendSignUpCode).toHaveBeenCalledWith({ username: 'taro@example.com' })
  })

  it('再送信の回数が上限に達したらエラーを表示する', async () => {
    vi.mocked(resendSignUpCode).mockRejectedValue(cognitoError('LimitExceededException'))
    renderRoute(path)
    await userEvent.click(screen.getByRole('button', { name: 'コードを再送信' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '送信回数の上限に達しました。しばらくしてからお試しください',
    )
  })
})
