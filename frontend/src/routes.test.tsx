import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { routes } from './routes'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
}

describe('routes', () => {
  it('/ で共通デザインの確認画面が表示される', () => {
    renderAt('/')
    expect(screen.getByRole('heading', { level: 1, name: 'サウナ日和' })).toBeInTheDocument()
    expect(screen.getByText('©2026 サウナ日和')).toBeInTheDocument()
  })

  it('存在しないURLでは「ページが見つかりません」を表示する', () => {
    renderAt('/no-such-page')
    expect(screen.getByRole('heading', { name: 'ページが見つかりません' })).toBeInTheDocument()
  })
})
