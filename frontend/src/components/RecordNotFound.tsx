import { Link } from 'react-router'

/** 他人の記録・存在しない記録（API が 404）のときの表示。閲覧・編集で共通 */
export function RecordNotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-xl">記録が見つかりません</h1>
      <Link to="/records" className="text-sm font-bold text-primary-dark">
        一覧へ戻る
      </Link>
    </div>
  )
}
