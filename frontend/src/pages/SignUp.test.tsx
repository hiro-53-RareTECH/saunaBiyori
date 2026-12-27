import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getCurrentUser, signUp } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cognitoError, renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')

async function fill({ password = 'totonou-2026', passwordConfirm = 'totonou-2026' } = {}) {
  await screen.findByRole('heading', { name: 'はじめまして' })
  await userEvent.type(screen.getByLabelText('ユーザー名'), 'サウナ太郎')
  await userEvent.type(screen.getByLabelText('メールアドレス'), 'taro@example.com')
  await userEvent.type(screen.getByLabelText('パスワード'), password)
  await userEvent.type(screen.getByLabelText('パスワード（確認用）'), passwordConfirm)
  await userEvent.click(screen.getByRole('button', { name: '新規登録' }))
}

describe('SignUp', () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error('UserUnAuthenticatedException'))
  })

  it('登録に成功したら /signup/confirm?email= へ移動する', async () => {
    vi.mocked(signUp).mockResolvedValue({
      isSignUpComplete: false,
      nextStep: { signUpStep: 'CONFIRM_SIGN_UP', codeDeliveryDetails: {} },
    })
    const { router } = renderRoute('/signup')
    await fill()

    expect(await screen.findByRole('heading', { name: 'あと少しで登録完了です' })).toBeInTheDocument()
    expect(router.state.location.search).toBe('?email=taro%40example.com')
    expect(signUp).toHaveBeenCalledWith({
      username: 'taro@example.com',
      password: 'totonou-2026',
      options: {
        userAttributes: { email: 'taro@example.com', preferred_username: 'サウナ太郎' },
        autoSignIn: true,
      },
    })
  })

  it('パスワード（確認用）が一致しないと signUp を呼ばずにエラーを表示する', async () => {
    renderRoute('/signup')
    await fill({ passwordConfirm: 'password999' })

    expect(screen.getByLabelText('パスワード（確認用）')).toHaveAccessibleDescription('パスワードが一致しません')
    expect(signUp).not.toHaveBeenCalled()
  })

  it('パスワードが8文字未満だと signUp を呼ばずにエラーを表示する', async () => {
    renderRoute('/signup')
    await fill({ password: 'short', passwordConfirm: 'short' })

    expect(screen.getByLabelText('パスワード')).toHaveAccessibleDescription('パスワードは8文字以上で入力してください')
    expect(signUp).not.toHaveBeenCalled()
  })

  it.each([
    ['19900101', '生年月日などの日付を含むパスワードは使えません'],
    ['password1', 'よく使われていて推測されやすいパスワードは使えません'],
    ['taro-sauna', 'メールアドレスやユーザー名を含むパスワードは使えません'],
  ])('推測されやすいパスワード（%s）だと signUp を呼ばずにエラーを表示する', async (password, message) => {
    renderRoute('/signup')
    await fill({ password, passwordConfirm: password })

    expect(screen.getByLabelText('パスワード')).toHaveAccessibleDescription(message)
    expect(signUp).not.toHaveBeenCalled()
  })

  it.each([
    ['UsernameExistsException', 'このメールアドレスは既に登録されています'],
    ['InvalidPasswordException', 'パスワードは8文字以上で入力してください'],
  ])('%s のときは「%s」を表示する', async (name, message) => {
    vi.mocked(signUp).mockRejectedValue(cognitoError(name))
    renderRoute('/signup')
    await fill()

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })
})
