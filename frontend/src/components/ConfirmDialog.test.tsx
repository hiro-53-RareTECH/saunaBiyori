import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

function renderDialog(props: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  render(
    <ConfirmDialog
      open
      title="本当に削除しますか？"
      description="この操作は取り消せません。"
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...props}
    />,
  )
  return { onConfirm, onCancel }
}

describe('ConfirmDialog', () => {
  it('閉じているときは何も出さない', () => {
    renderDialog({ open: false })
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('タイトルと説明をダイアログの名前・説明にし、キャンセルにフォーカスする', () => {
    renderDialog()
    const dialog = screen.getByRole('alertdialog', { name: '本当に削除しますか？' })
    expect(dialog).toHaveAccessibleDescription('この操作は取り消せません。')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('button', { name: 'キャンセル' })).toHaveFocus()
  })

  it('OK で onConfirm、キャンセル・Esc で onCancel', async () => {
    const { onConfirm, onCancel } = renderDialog()

    await userEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    await userEvent.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(2)
  })

  it('処理中はボタンを押せず、Esc でも閉じない。エラーはダイアログの中に出す', async () => {
    const { onCancel } = renderDialog({ pending: true, error: '削除できませんでした' })

    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '処理中…' })).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    expect(onCancel).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('削除できませんでした')
  })
})
