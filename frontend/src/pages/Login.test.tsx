import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getCurrentUser, signIn, signOut } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureProfile } from '../auth/ensureProfile'
import { cognitoError, renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')
vi.mock('../auth/ensureProfile')

async function fillAndSubmit() {
  await screen.findByRole('heading', { name: 'おかえりなさい' })
  await userEvent.type(screen.getByLabelText('メールアドレス'), 'taro@example.com')
  await userEvent.type(screen.getByLabelText('パスワード'), 'password123')
  // 送信後は /records の RequireAuth がログイン済みと判定する
  vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
  await userEvent.click(screen.getByRole('button', { name: 'ログイン' }))
}

describe('Login', () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error('UserUnAuthenticatedException'))
    vi.mocked(ensureProfile).mockResolvedValue({ id: 1, username: '太郎', profileImageUrl: null, totalCount: 0 })
  })

  it('ログインに成功したら ensureProfile() を呼んで /records へ移動する', async () => {
    vi.mocked(signIn).mockResolvedValue({ isSignedIn: true, nextStep: { signInStep: 'DONE' } })
    const { router } = renderRoute('/login')
    await fillAndSubmit()

    expect(await screen.findByRole('heading', { name: 'サウナ記録一覧（準備中）' })).toBeInTheDocument()
    expect(signIn).toHaveBeenCalledWith({ username: 'taro@example.com', password: 'password123' })
    expect(ensureProfile).toHaveBeenCalledOnce()
    expect(router.state.location.pathname).toBe('/records')
  })

  it('未確認のユーザーなら /signup/confirm へ移動する', async () => {
    vi.mocked(signIn).mockResolvedValue({ isSignedIn: false, nextStep: { signInStep: 'CONFIRM_SIGN_UP' } })
    const { router } = renderRoute('/login')
    await fillAndSubmit()

    expect(await screen.findByRole('heading', { name: 'あと少しで登録完了です' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/signup/confirm')
    expect(router.state.location.search).toBe('?email=taro%40example.com')
    expect(ensureProfile).not.toHaveBeenCalled()
  })

  it('パスワードが違うとエラーメッセージを表示する', async () => {
    vi.mocked(signIn).mockRejectedValue(cognitoError('NotAuthorizedException'))
    const { router } = renderRoute('/login')
    await fillAndSubmit()

    expect(await screen.findByRole('alert')).toHaveTextContent('メールアドレスまたはパスワードが正しくありません')
    expect(router.state.location.pathname).toBe('/login')
  })

  it('プロフィールの作成に失敗したらログアウトしてエラーを表示する', async () => {
    vi.mocked(signIn).mockResolvedValue({ isSignedIn: true, nextStep: { signInStep: 'DONE' } })
    vi.mocked(ensureProfile).mockRejectedValue(new Error('network'))
    vi.mocked(signOut).mockResolvedValue()
    const { router } = renderRoute('/login')
    await fillAndSubmit()

    expect(await screen.findByRole('alert')).toHaveTextContent('エラーが発生しました')
    expect(signOut).toHaveBeenCalledOnce()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('未入力では signIn を呼ばずに項目ごとのエラーを表示する', async () => {
    renderRoute('/login')
    await userEvent.click(await screen.findByRole('button', { name: 'ログイン' }))

    expect(screen.getByLabelText('メールアドレス')).toHaveAccessibleDescription('メールアドレスを入力してください')
    expect(screen.getByLabelText('パスワード')).toHaveAccessibleDescription('パスワードを入力してください')
    await waitFor(() => expect(signIn).not.toHaveBeenCalled())
  })

  it('「パスワードをお忘れですか？」で /password-reset へ移動する', async () => {
    const { router } = renderRoute('/login')
    await userEvent.click(await screen.findByRole('link', { name: 'パスワードをお忘れですか？' }))

    expect(await screen.findByRole('heading', { name: 'パスワードをお忘れの方' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/password-reset')
  })
})
