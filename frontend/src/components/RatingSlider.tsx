import { useId, type ReactNode } from 'react'
import { StarIcon } from './icons'

type Props = {
  label: string
  icon: ReactNode
  value: number
  onChange: (value: number) => void
  /** 総合評価は大きく表示する */
  emphasis?: boolean
  error?: string
}

/** 評価のスライダー（1.0〜5.0、0.1刻み。docs/screens.md） */
export function RatingSlider({ label, icon, value, onChange, emphasis = false, error }: Props) {
  const id = useId()
  const errorId = `${id}-error`

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="flex items-center gap-2 text-xs font-bold text-ink">
          <span className="text-primary-dark">{icon}</span>
          {label}
        </label>
        <span
          className={`flex items-center gap-1 font-heading font-bold text-primary-dark ${emphasis ? 'text-xl' : 'text-base'}`}
          aria-hidden="true"
        >
          <StarIcon className={emphasis ? 'size-5' : 'size-4'} />
          {value.toFixed(1)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={1}
        max={5}
        step={0.1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={value.toFixed(1)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="w-full accent-primary"
      />
      {error && (
        <p id={errorId} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
