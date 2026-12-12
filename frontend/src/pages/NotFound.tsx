import { Link } from 'react-router'
import { PageLayout } from '../components/PageLayout'

export default function NotFound() {
  return (
    <PageLayout>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <h1 className="text-xl">ページが見つかりません</h1>
        <Link to="/" className="text-sm font-bold text-primary-dark">
          トップへ戻る
        </Link>
      </div>
    </PageLayout>
  )
}
