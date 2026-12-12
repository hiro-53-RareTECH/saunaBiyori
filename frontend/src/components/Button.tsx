import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'secondary' | 'danger'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
}

const variantClass: Record<Variant, string> = {
  // 塗りつぶし（ログイン・投稿するなど主な操作）
  primary: 'bg-primary text-white shadow-button hover:brightness-95',
  // 枠線（新規登録・キャンセルなど）
  secondary: 'border border-primary bg-surface text-primary-dark hover:bg-primary-soft/40',
  // 削除の確定
  danger: 'bg-danger text-white hover:brightness-95',
}

/** 角丸（pill）のボタン。幅は親いっぱい */
export function Button({ variant = 'primary', type = 'button', className = '', ...props }: Props) {
  return (
    <button
      type={type}
      className={`font-heading w-full rounded-full px-6 py-3.5 text-sm font-bold tracking-wider transition disabled:cursor-not-allowed disabled:opacity-50 ${variantClass[variant]} ${className}`}
      {...props}
    />
  )
}
