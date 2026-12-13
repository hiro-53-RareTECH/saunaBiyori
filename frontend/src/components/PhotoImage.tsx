import { useState } from 'react'
import { PhotoPlaceholder } from './PhotoPlaceholder'

type Props = {
  /** 署名付きURL（または createObjectURL の URL） */
  src: string
  alt: string
  className?: string
  /** 読み込みに失敗したとき（期限切れなら URL を取り直す。lib/photoUrl.ts） */
  onError?: () => void
}

/**
 * 写真。読み込みに失敗したらプレースホルダーを出す。
 * 取り直して src が変わったら、もう一度読み込む。
 */
export function PhotoImage({ src, alt, className = '', onError }: Props) {
  const [failedSrc, setFailedSrc] = useState<string>()
  if (failedSrc === src) return <PhotoPlaceholder label="写真を表示できません" className={className} />
  return (
    <img
      src={src}
      alt={alt}
      className={`object-cover ${className}`}
      onError={() => {
        setFailedSrc(src)
        onError?.()
      }}
    />
  )
}
