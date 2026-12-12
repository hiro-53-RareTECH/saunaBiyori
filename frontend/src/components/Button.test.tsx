import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './Button'

describe('Button', () => {
  it('既定では type="button" で、押すと onClick が呼ばれる', async () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>ログイン</Button>)
    const button = screen.getByRole('button', { name: 'ログイン' })
    expect(button).toHaveAttribute('type', 'button')
    await userEvent.click(button)
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('disabled のときは押せない', async () => {
    const onClick = vi.fn()
    render(<Button disabled onClick={onClick}>送信</Button>)
    await userEvent.click(screen.getByRole('button', { name: '送信' }))
    expect(onClick).not.toHaveBeenCalled()
  })
})
