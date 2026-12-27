import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { confirmResetPassword, getCurrentUser, resetPassword, signOut } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cognitoError, renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')

const path = '/new-password?email=taro%40example.com'

type Input = { code?: string; password?: string; confirm?: string }

async function submit({ code = '123456', password = 'newpass123', confirm = password }: Input = {}) {
  if (code) await userEvent.type(screen.getByLabelText('確認コード'), code)
  if (password) await userEvent.type(screen.getByLabelText('新しいパスワード'), password)
  if (confirm) await userEvent.type(screen.getByLabelText('新しいパスワード（確認用）'), confirm)
  await userEvent.click(screen.getByRole('button', { name: 'パスワードを変更する' }))
}

describe('NewPassword', () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error('UserUnAuthenticatedException'))
  })

  it('email のクエリがなければ /password-reset へ戻す', async () => {
    const { router } = renderRoute('/new-password')

    expect(await screen.findByRole('heading', { name: 'パスワードをお忘れの方' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/password-reset')
  })

  it('変更に成功したら /completed-password へ移動する', async () => {
    vi.mocked(confirmResetPassword).mockResolvedValue()
    const { router } = renderRoute(path)
    await submit()

    expect(await screen.findByRole('heading', { name: 'パスワード変更完了' })).toBeInTheDocument()
    expect(confirmResetPassword).toHaveBeenCalledWith({
      username: 'taro@example.com',
      confirmationCode: '123456',
      newPassword: 'newpass123',
    })
    expect(router.state.location.pathname).toBe('/completed-password')
    expect(signOut).not.toHaveBeenCalled()
  })

  it('ログイン済みで変更したらログアウトしてから /completed-password へ移動する', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
    vi.mocked(confirmResetPassword).mockResolvedValue()
    vi.mocked(signOut).mockResolvedValue()
    const { router } = renderRoute(path)
    await submit()

    expect(await screen.findByRole('heading', { name: 'パスワード変更完了' })).toBeInTheDocument()
    expect(signOut).toHaveBeenCalledOnce()
    expect(router.state.location.pathname).toBe('/completed-password')
  })

  it.each([
    ['CodeMismatchException', '確認コードが正しくありません'],
    ['ExpiredCodeException', '確認コードの有効期限が切れています。コードを再送信してください'],
    ['InvalidPasswordException', 'パスワードは8文字以上で入力してください'],
    ['LimitExceededException', '送信回数の上限に達しました。しばらくしてからお試しください'],
  ])('%s のときは「%s」を表示する', async (name, message) => {
    vi.mocked(confirmResetPassword).mockRejectedValue(cognitoError(name))
    const { router } = renderRoute(path)
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(router.state.location.pathname).toBe('/new-password')
  })

  it('確認用のパスワードが一致しなければ confirmResetPassword を呼ばない', async () => {
    renderRoute(path)
    await submit({ password: 'newpass123', confirm: 'newpass124' })

    expect(screen.getByLabelText('新しいパスワード（確認用）')).toHaveAccessibleDescription('パスワードが一致しません')
    expect(confirmResetPassword).not.toHaveBeenCalled()
  })

  it('確認コードが6桁の数字でない・パスワードが8文字未満なら confirmResetPassword を呼ばない', async () => {
    renderRoute(path)
    await submit({ code: '12ab', password: 'short' })

    expect(screen.getByLabelText('確認コード')).toHaveAccessibleDescription('6桁の確認コードを入力してください')
    expect(screen.getByLabelText('新しいパスワード')).toHaveAccessibleDescription(
      'パスワードは8文字以上で入力してください',
    )
    expect(confirmResetPassword).not.toHaveBeenCalled()
  })

  it('推測されやすいパスワードなら confirmResetPassword を呼ばない', async () => {
    renderRoute(path)
    await submit({ password: '12345678' })

    expect(screen.getByLabelText('新しいパスワード')).toHaveAccessibleDescription(
      '同じ文字のくり返しや連続した文字の並びは使えません',
    )
    expect(confirmResetPassword).not.toHaveBeenCalled()
  })

  it('コードを再送信すると resetPassword を呼び「再送信しました」に変わる', async () => {
    vi.mocked(resetPassword).mockResolvedValue({
      isPasswordReset: false,
      nextStep: {
        resetPasswordStep: 'CONFIRM_RESET_PASSWORD_WITH_CODE',
        codeDeliveryDetails: { deliveryMedium: 'EMAIL' },
      },
    })
    renderRoute(path)
    await userEvent.click(screen.getByRole('button', { name: 'コードを再送信' }))

    expect(await screen.findByRole('status')).toHaveTextContent('再送信しました')
    expect(resetPassword).toHaveBeenCalledWith({ username: 'taro@example.com' })
  })

  it('再送信の回数が上限に達したらエラーを表示する', async () => {
    vi.mocked(resetPassword).mockRejectedValue(cognitoError('LimitExceededException'))
    renderRoute(path)
    await userEvent.click(screen.getByRole('button', { name: 'コードを再送信' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '送信回数の上限に達しました。しばらくしてからお試しください',
    )
  })
})
