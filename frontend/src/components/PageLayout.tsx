import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  /** 左上（戻るボタンなど） */
  header?: ReactNode
  /**
   * タブレット・PC（md 以上）での枠の幅。スマホでは常に 390px。
   * narrow: ログイン・登録などのフォーム、medium: 記録の作成・閲覧・マイページ、wide: 記録の一覧
   */
  width?: 'narrow' | 'medium' | 'wide'
}

const widthClass = {
  narrow: 'md:max-w-[480px]',
  medium: 'md:max-w-2xl lg:max-w-3xl',
  wide: 'md:max-w-3xl lg:max-w-6xl',
} as const

/**
 * 画面の枠。スマホ幅（390px）を基準にし、下部に著作権表示。
 * タブレット・PC では背景（backdrop）の上に、枠線・角丸・影のあるパネルとして中央に出す（docs/decisions.md #65）。
 * 枠の左右の余白は スマホ 1.5rem・md 以上 2.5rem。端まで広げる要素は `-mx-6 md:-mx-10` を使う。
 */
export function PageLayout({ children, header, width = 'narrow' }: Props) {
  return (
    <div
      className={`mx-auto flex min-h-dvh w-full max-w-[390px] flex-col bg-cream px-6 md:my-10 md:min-h-[calc(100dvh-5rem)] md:overflow-hidden md:rounded-card md:border md:border-line md:px-10 md:shadow-card ${widthClass[width]}`}
    >
      {header && <header className="pt-6 md:pt-8">{header}</header>}
      <main className="flex flex-1 flex-col py-6 md:py-8">{children}</main>
      <footer className="pb-4 text-center text-[10px] text-muted">©2026 サウナ日和</footer>
    </div>
  )
}
