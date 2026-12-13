import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getCurrentUser, signOut } from 'aws-amplify/auth'
import { describe, expect, it, vi } from 'vitest'
import { renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')

describe('MyPagePlaceholder', () => {
  it('ログアウトするとキャッシュを消して Start 画面へ移動する', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
    vi.mocked(signOut).mockImplementation(async () => {
      vi.mocked(getCurrentUser).mockRejectedValue(new Error('UserUnAuthenticatedException'))
    })
    const { router, queryClient } = renderRoute('/mypage')
    queryClient.setQueryData(['profile'], { id: 1 })

    await userEvent.click(await screen.findByRole('button', { name: 'ログアウト（仮）' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'サウナ日和' })).toBeInTheDocument()
    expect(signOut).toHaveBeenCalledOnce()
    expect(queryClient.getQueryData(['profile'])).toBeUndefined()
    expect(router.state.location.pathname).toBe('/')
  })

  it('左上の戻るで一覧へ戻る', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ userId: 'sub-1', username: 'sub-1' })
    const { router } = renderRoute('/mypage')

    await screen.findByRole('heading', { name: 'マイページ（準備中）' })
    await userEvent.click(screen.getByRole('link', { name: '戻る' }))

    expect(router.state.location.pathname).toBe('/records')
  })
})
