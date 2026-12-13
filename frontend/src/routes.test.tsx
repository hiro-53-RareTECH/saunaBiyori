import { screen } from '@testing-library/react'
import { getCurrentUser } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderRoute } from './test/renderRoute'

vi.mock('aws-amplify/auth')

function signedIn() {
  vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
}

describe('routes', () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error('UserUnAuthenticatedException'))
  })

  it('未ログインで / を開くと Start 画面が表示される', async () => {
    renderRoute('/')
    expect(await screen.findByRole('heading', { level: 1, name: 'サウナ日和' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ログイン' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '新規登録' })).toBeInTheDocument()
  })

  it('未ログインで /records を開くと /login へ移動する', async () => {
    const { router } = renderRoute('/records')
    expect(await screen.findByRole('heading', { name: 'おかえりなさい' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('ログイン済みなら /records の仮画面が表示される', async () => {
    signedIn()
    renderRoute('/records')
    expect(await screen.findByRole('heading', { name: 'サウナ記録一覧（準備中）' })).toBeInTheDocument()
  })

  it.each(['/', '/login', '/signup'])('ログイン済みで %s を開くと /records へ移動する', async (path) => {
    signedIn()
    const { router } = renderRoute(path)
    expect(await screen.findByRole('heading', { name: 'サウナ記録一覧（準備中）' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/records')
  })

  it('存在しないURLでは「ページが見つかりません」を表示する', () => {
    renderRoute('/no-such-page')
    expect(screen.getByRole('heading', { name: 'ページが見つかりません' })).toBeInTheDocument()
  })
})
