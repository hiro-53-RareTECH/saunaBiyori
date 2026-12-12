import { Link } from 'react-router'

type Props = {
  /** 戻り先の画面URL（docs/screens.md の「左上の戻る」） */
  to: string
  label?: string
}

/** 左上の丸い戻るボタン */
export function BackButton({ to, label = '戻る' }: Props) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="inline-flex size-10 items-center justify-center rounded-full bg-surface text-ink shadow-card hover:bg-primary-soft/50"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  )
}
