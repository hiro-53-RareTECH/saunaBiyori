import { useNavigate } from 'react-router'
import { Button } from '../components/Button'
import { PageLayout } from '../components/PageLayout'

export default function PasswordChanged() {
  const navigate = useNavigate()

  return (
    <div className="relative mx-auto max-w-[390px] overflow-hidden md:max-w-[480px]">
      <PageLayout>
        <div className="relative flex flex-1 flex-col items-center justify-center text-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-accent/20 text-accent">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="m5 12 5 5 9-10" />
            </svg>
          </div>
          <h1 className="mt-6 text-xl">パスワード変更完了</h1>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            パスワードの変更が完了しました。
            <br />
            新しいパスワードでログインしてください。
          </p>
          <Button className="mt-8" onClick={() => navigate('/login')}>
            ログイン画面へ戻る
          </Button>
        </div>
      </PageLayout>
      {/* 背景のぼかし（装飾）。PageLayout の背景より手前に、四隅だけに出す */}
      <div aria-hidden="true" className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-accent/20 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 -left-16 size-48 rounded-full bg-primary/20 blur-3xl" />
    </div>
  )
}
