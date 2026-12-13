type Props = {
  className?: string
}

/** 写真がないときに写真枠に表示する図形（山と太陽の線画） */
export function PhotoPlaceholder({ className = '' }: Props) {
  return (
    <div role="img" aria-label="写真はありません" className={`flex items-center justify-center bg-primary ${className}`}>
      <svg width="64" height="48" viewBox="0 0 64 48" fill="none" stroke="white" strokeWidth="2" strokeOpacity="0.85" aria-hidden="true">
        <path d="M4 42l18-22 12 14 8-9 18 17z" strokeLinejoin="round" />
        <circle cx="46" cy="10" r="5" />
      </svg>
    </div>
  )
}
