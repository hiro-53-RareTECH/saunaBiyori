import { BackButton } from './BackButton'

type Props = {
  /** 左上の戻るボタンの戻り先 */
  backTo: string
  title?: string
}

/** 左上の戻るボタンと画面タイトル */
export function ScreenHeader({ backTo, title }: Props) {
  return (
    <div className="flex items-center gap-3">
      <BackButton to={backTo} />
      {title && <p className="font-heading text-base font-bold">{title}</p>}
    </div>
  )
}
