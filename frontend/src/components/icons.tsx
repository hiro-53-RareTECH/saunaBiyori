/** 画面で使う小さなアイコン（装飾用。意味はラベルで伝える） */
type Props = { className?: string }

const base = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

export function ThermometerIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z" />
    </svg>
  )
}

export function DropIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11z" />
    </svg>
  )
}

export function LeafIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15" />
      <path d="M5 19l8-8" />
    </svg>
  )
}

export function StarIcon({ className }: Props) {
  return (
    <svg {...base} fill="currentColor" stroke="none" className={className}>
      <path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" />
    </svg>
  )
}

export function HeartIcon({ className, filled = false }: Props & { filled?: boolean }) {
  return (
    <svg {...base} fill={filled ? 'currentColor' : 'none'} className={className}>
      <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />
    </svg>
  )
}

export function CameraIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8.5 7l1.5-3h4l1.5 3" />
      <circle cx="12" cy="13.5" r="3.2" />
    </svg>
  )
}

export function PlusIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function CloseIcon({ className }: Props) {
  return (
    <svg {...base} strokeWidth={2.2} className={className}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

export function PencilIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M4 20h4L19 9l-4-4L4 16z" />
    </svg>
  )
}

export function TrashIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
    </svg>
  )
}

export function PersonIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  )
}

export function CalendarIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  )
}

export function LogoutIcon({ className }: Props) {
  return (
    <svg {...base} className={className}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5M21 12H9" />
    </svg>
  )
}
