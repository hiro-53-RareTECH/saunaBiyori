import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getCurrentUser } from 'aws-amplify/auth'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderRoute } from '../test/renderRoute'

vi.mock('aws-amplify/auth')

describe('PasswordChanged', () => {
  beforeEach(() => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error('UserUnAuthenticatedException'))
  })

  it('「ログイン画面へ戻る」で /login へ移動する', async () => {
    const { router } = renderRoute('/completed-password')
    await userEvent.click(screen.getByRole('button', { name: 'ログイン画面へ戻る' }))

    expect(await screen.findByLabelText('メールアドレス')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })
})
