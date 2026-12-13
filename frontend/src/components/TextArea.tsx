import { useId, type TextareaHTMLAttributes } from 'react'

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'value'> & {
  label: string
  value: string
  /** 文字数の上限。カウンター（n/上限）を表示し、超えたら赤くする（入力は止めない） */
  limit: number
  error?: string
}

/** ラベルと文字数カウンター付きの複数行の入力欄 */
export function TextArea({ label, value, limit, error, className = '', ...props }: Props) {
  const id = useId()
  const errorId = `${id}-error`
  const over = value.length > limit

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-xs font-bold text-ink">
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`min-h-32 w-full resize-y rounded-field border bg-surface px-4 py-3.5 text-sm leading-relaxed text-ink placeholder:text-muted/70 focus:outline-2 focus:outline-primary/40 ${
          error ? 'border-danger' : 'border-line'
        } ${className}`}
        {...props}
      />
      <div className="flex items-start justify-between gap-2">
        {error ? (
          <p id={errorId} className="text-xs text-danger">
            {error}
          </p>
        ) : (
          <span />
        )}
        <p className={`text-[10px] ${over ? 'text-danger' : 'text-muted'}`}>
          {value.length}/{limit}
        </p>
      </div>
    </div>
  )
}
