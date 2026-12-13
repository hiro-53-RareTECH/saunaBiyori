import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getCurrentUser, resetPassword } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cognitoError, renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')

async function submitEmail(email = 'taro@example.com') {
  if (email) await userEvent.type(screen.getByLabelText('メールアドレス'), email)
  await userEvent.click(screen.getByRole('button', { name: '確認コードを送信' }))
}

describe('PasswordReset', () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error('UserUnAuthenticatedException'))
  })

  it('コードを送信したら /new-password?email= へ移動する', async () => {
    vi.mocked(resetPassword).mockResolvedValue({
      isPasswordReset: false,
      nextStep: {
        resetPasswordStep: 'CONFIRM_RESET_PASSWORD_WITH_CODE',
        codeDeliveryDetails: { deliveryMedium: 'EMAIL' },
      },
    })
    const { router } = renderRoute('/password-reset')
    await submitEmail()

    expect(await screen.findByText(/taro@example\.com に確認コードを送信しました/)).toBeInTheDocument()
    expect(resetPassword).toHaveBeenCalledWith({ username: 'taro@example.com' })
    expect(router.state.location.pathname).toBe('/new-password')
    expect(router.state.location.search).toBe('?email=taro%40example.com')
  })

  it('登録されていないメールアドレス（UserNotFoundException）でも同じく /new-password へ移動する', async () => {
    vi.mocked(resetPassword).mockRejectedValue(cognitoError('UserNotFoundException'))
    const { router } = renderRoute('/password-reset')
    await submitEmail('nobody@example.com')

    expect(await screen.findByText(/nobody@example\.com に確認コードを送信しました/)).toBeInTheDocument()
    expect(router.state.location.search).toBe('?email=nobody%40example.com')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('メールアドレスが空なら resetPassword を呼ばない', async () => {
    renderRoute('/password-reset')
    await submitEmail('')

    expect(screen.getByLabelText('メールアドレス')).toHaveAccessibleDescription('メールアドレスを入力してください')
    expect(resetPassword).not.toHaveBeenCalled()
  })

  it('送信回数の上限に達したらエラーを表示する', async () => {
    vi.mocked(resetPassword).mockRejectedValue(cognitoError('LimitExceededException'))
    const { router } = renderRoute('/password-reset')
    await submitEmail()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '送信回数の上限に達しました。しばらくしてからお試しください',
    )
    expect(router.state.location.pathname).toBe('/password-reset')
  })

  it('ログイン済みでも開ける', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
    const { router } = renderRoute('/password-reset')

    expect(await screen.findByRole('heading', { name: 'パスワードをお忘れの方' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/password-reset')
  })
})
