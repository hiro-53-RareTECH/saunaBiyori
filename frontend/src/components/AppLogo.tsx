type Props = {
  size?: 'sm' | 'md' | 'lg'
}

const sizeClass = { sm: 'size-9', md: 'size-14', lg: 'size-20' } as const

/** 湯気と波のロゴ（丸い背景つき） */
export function AppLogo({ size = 'lg' }: Props) {
  return (
    <span className={`inline-flex items-center justify-center rounded-full bg-primary-soft ${sizeClass[size]}`}>
      <svg viewBox="0 0 48 48" className="size-3/5" fill="none" strokeLinecap="round" strokeWidth="2.6" aria-hidden="true">
        <g className="stroke-primary">
          <path d="M16 6c-2 3 2 5 0 8" />
          <path d="M24 6c-2 3 2 5 0 8" />
          <path d="M32 6c-2 3 2 5 0 8" />
        </g>
        <g className="stroke-accent">
          <path d="M8 26c4-3 8-3 12 0s8 3 12 0 8-3 8 0" />
          <path d="M8 35c4-3 8-3 12 0s8 3 12 0 8-3 8 0" />
        </g>
      </svg>
    </span>
  )
}
