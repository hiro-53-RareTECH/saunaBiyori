type Props = {
  children?: string
  tone?: 'error' | 'info'
}

/** フォーム全体へのメッセージ（Cognito のエラーなど）。内容がなければ何も出さない */
export function FormAlert({ children, tone = 'error' }: Props) {
  if (!children) return null
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-field px-4 py-3 text-xs ${
        tone === 'error' ? 'bg-danger-soft text-danger' : 'bg-primary-soft text-primary-dark'
      }`}
    >
      {children}
    </p>
  )
}
