import { AppLogo } from '../components/AppLogo'
import { BackButton } from '../components/BackButton'
import { Button } from '../components/Button'
import { PageLayout } from '../components/PageLayout'
import { PasswordField } from '../components/PasswordField'
import { TextField } from '../components/TextField'

/**
 * 共通デザインの確認用の仮画面（roadmap 0章）。
 * 1章で / を Start 画面に置き換えたら、このファイルは削除する。
 */
export default function DesignPreview() {
  return (
    <PageLayout header={<BackButton to="/" />}>
      <div className="flex flex-col items-center gap-3 text-center">
        <AppLogo />
        <h1 className="text-3xl tracking-widest">サウナ日和</h1>
        <p className="text-xs text-muted">今日のサウナ、忘れないうちに。</p>
      </div>

      <section aria-labelledby="buttons" className="mt-10 flex flex-col gap-4">
        <h2 id="buttons" className="text-sm">ボタン</h2>
        <Button>ログイン</Button>
        <Button variant="secondary">新規登録</Button>
        <div className="flex gap-3">
          <Button variant="secondary">キャンセル</Button>
          <Button variant="danger">OK</Button>
        </div>
        <Button disabled>送信中…</Button>
      </section>

      <section aria-labelledby="fields" className="mt-10 flex flex-col gap-5 rounded-card bg-surface p-5 shadow-card">
        <h2 id="fields" className="text-sm">入力欄</h2>
        <TextField label="メールアドレス" type="email" placeholder="sauna.taro@example.com" autoComplete="email" />
        <PasswordField label="パスワード" placeholder="8文字以上" autoComplete="current-password" />
        <TextField label="ユーザー名" defaultValue="" error="ユーザー名を入力してください" />
        <a href="#" className="self-end text-xs font-bold text-primary-dark">
          パスワードをお忘れですか？
        </a>
      </section>

      <section aria-labelledby="colors" className="mt-10 flex flex-col gap-3">
        <h2 id="colors" className="text-sm">色</h2>
        <div className="grid grid-cols-5 gap-2 text-[10px] text-muted">
          {[
            ['bg-cream border border-line', 'cream'],
            ['bg-primary', 'primary'],
            ['bg-primary-dark', 'primary-dark'],
            ['bg-primary-soft', 'primary-soft'],
            ['bg-accent', 'accent'],
            ['bg-danger', 'danger'],
            ['bg-ink', 'ink'],
            ['bg-muted', 'muted'],
            ['bg-line', 'line'],
            ['bg-surface border border-line', 'surface'],
          ].map(([cls, name]) => (
            <div key={name} className="flex flex-col items-center gap-1">
              <span className={`size-10 rounded-full ${cls}`} />
              {name}
            </div>
          ))}
        </div>
      </section>
    </PageLayout>
  )
}
