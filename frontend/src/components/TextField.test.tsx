import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TextField } from './TextField'

describe('TextField', () => {
  it('ラベルで入力欄を取得できる', () => {
    render(<TextField label="メールアドレス" type="email" />)
    expect(screen.getByLabelText('メールアドレス')).toHaveAttribute('type', 'email')
  })

  it('エラーがあると表示し、入力欄と結びつける', () => {
    render(<TextField label="ユーザー名" error="ユーザー名を入力してください" />)
    const input = screen.getByLabelText('ユーザー名')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('ユーザー名を入力してください')
  })
})
