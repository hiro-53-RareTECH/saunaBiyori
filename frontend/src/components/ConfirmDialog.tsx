import { useEffect, useId, useRef } from 'react'
import { Button } from './Button'
import { TrashIcon } from './icons'

type Props = {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
  /** 処理中は両方のボタンを押せなくし、Esc・背景でも閉じない */
  pending?: boolean
  /** 失敗したときのメッセージ（ダイアログの中に表示する） */
  error?: string
}

/**
 * 削除などの確認ダイアログ（docs/screens/RecordList_delete-dialog.png）。
 * 開いたらキャンセルにフォーカスする（誤って Enter で確定しないように）。Esc・背景のクリックはキャンセル。
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'OK',
  cancelLabel = 'キャンセル',
  onConfirm,
  onCancel,
  pending = false,
  error,
}: Props) {
  const titleId = useId()
  const descriptionId = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    cancelRef.current?.focus()
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pending) onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, pending, onCancel])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-8">
      {/* 背景。押すとキャンセル（キーボードでは Esc） */}
      <div className="absolute inset-0 bg-ink/40" aria-hidden="true" onClick={() => !pending && onCancel()} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="relative flex w-full max-w-[326px] flex-col items-center gap-3 rounded-card bg-surface px-6 py-7 text-center shadow-card"
      >
        <span className="inline-flex size-12 items-center justify-center rounded-full bg-danger-soft text-danger">
          <TrashIcon className="size-5" />
        </span>
        <h2 id={titleId} className="text-base">
          {title}
        </h2>
        <p id={descriptionId} className="text-xs leading-relaxed text-muted">
          {description}
        </p>
        {error && (
          <p role="alert" className="w-full rounded-field bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}
        <div className="mt-2 grid w-full grid-cols-2 gap-3">
          <Button ref={cancelRef} variant="secondary" onClick={onCancel} disabled={pending} className="px-2">
            {cancelLabel}
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={pending} className="px-2">
            {pending ? '処理中…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
