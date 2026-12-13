import { useNavigate } from 'react-router'
import { AppLogo } from '../components/AppLogo'
import { Button } from '../components/Button'
import { PageLayout } from '../components/PageLayout'

export default function Start() {
  const navigate = useNavigate()

  return (
    <PageLayout>
      <div className="flex flex-1 flex-col justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <AppLogo />
          <h1 className="text-3xl tracking-widest">サウナ日和</h1>
          <p className="text-xs text-muted">今日のサウナ、忘れないうちに。</p>
        </div>
        <div className="mt-10 flex flex-col gap-4">
          <Button onClick={() => navigate('/login')}>ログイン</Button>
          <Button variant="secondary" onClick={() => navigate('/signup')}>
            新規登録
          </Button>
        </div>
      </div>
      <p className="text-center text-xs text-muted">サ活を、気軽に記録しよう</p>
    </PageLayout>
  )
}
