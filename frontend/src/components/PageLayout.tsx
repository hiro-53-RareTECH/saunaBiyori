import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  /** 左上（戻るボタンなど） */
  header?: ReactNode
}

/** スマホ幅（390px）基準の画面の枠。下部に著作権表示 */
export function PageLayout({ children, header }: Props) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[390px] flex-col bg-cream px-6">
      {header && <header className="pt-6">{header}</header>}
      <main className="flex flex-1 flex-col py-6">{children}</main>
      <footer className="pb-4 text-center text-[10px] text-muted">©2026 サウナ日和</footer>
    </div>
  )
}
