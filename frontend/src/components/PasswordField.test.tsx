import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { PasswordField } from './PasswordField'

describe('PasswordField', () => {
  it('目のアイコンでパスワードの表示・非表示を切り替える', async () => {
    render(<PasswordField label="パスワード" />)
    const input = screen.getByLabelText('パスワード')
    expect(input).toHaveAttribute('type', 'password')

    await userEvent.click(screen.getByRole('button', { name: 'パスワードを表示する' }))
    expect(input).toHaveAttribute('type', 'text')

    await userEvent.click(screen.getByRole('button', { name: 'パスワードを隠す' }))
    expect(input).toHaveAttribute('type', 'password')
  })
})
