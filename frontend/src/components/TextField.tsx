import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  label: string
  /** APIの400レスポンス（errors.項目名）などのエラーメッセージ */
  error?: string
  /** 入力欄の右端に置く部品（パスワードの表示切り替えなど） */
  trailing?: ReactNode
}

/** ラベル付きの入力欄 */
export function TextField({ label, error, trailing, className = '', ...props }: Props) {
  const id = useId()
  const errorId = `${id}-error`

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-xs font-bold text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`w-full rounded-field border bg-surface px-4 py-3.5 text-sm text-ink placeholder:text-muted/70 focus:outline-2 focus:outline-primary/40 ${
            error ? 'border-danger' : 'border-line'
          } ${trailing ? 'pr-12' : ''} ${className}`}
          {...props}
        />
        {trailing && <div className="absolute inset-y-0 right-3 flex items-center">{trailing}</div>}
      </div>
      {error && (
        <p id={errorId} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
