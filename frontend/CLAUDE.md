# frontend（React + Vite + TypeScript）

## 構成（まだないものは、作るときにこの名前で作る）
- `src/pages/` 画面（1画面1ファイル。ファイル名は docs/screens.md の画面IDに合わせる）
- `src/components/` 複数の画面で使う部品。画面ではまずここの部品を使う
- `src/api/` APIを呼ぶ関数。画面から `fetch` を直接呼ばず、`src/api/client.ts` の `apiFetch()` を通す（`fetchAuthSession()` のアクセストークンを `Authorization: Bearer` で付ける）
- `src/auth/` Amplify（Cognito）関連。`RequireAuth`（認証が必要な画面のガード）、`GuestOnly`（ログイン前の画面。ログイン済みなら /records へ）、`ensureProfile()`、`requestPasswordReset()`（未登録のメールアドレスも成功扱い）、Cognito のエラーの日本語化（`errors.ts`）
- `src/lib/` 画面に依存しない関数（`date.ts`: 日本時間の今日 `todayInTokyo()`、日付の表示）
- `src/routes.tsx` ルーティング。URLは docs/screens.md のとおり
- `src/pages/RecordListPlaceholder.tsx` は 1章の動作確認用の仮画面（/records）。2章で RecordList に置き換え、仮のログアウトボタンは 4章のマイページに移す

## 決まりごと
- サーバーのデータ取得・更新は TanStack Query を使う（`useQuery` / `useMutation`）
- 一覧の並び順とページ番号は画面のURLのクエリ（`?sort=new&page=1`）で持つ。リロードしても状態が保たれるように
- フォームは `<form onSubmit>` で、`e.preventDefault()` してから `apiFetch` で JSON を送る
- 入力チェックは画面でも行うが、最終的な判定はAPIの400レスポンス（`{errors: {項目名: メッセージ}}`）を項目ごとに表示する
- `dangerouslySetInnerHTML` は使わない（感想などの入力値を表示するため。ESLint でもエラーにしている）
- ログアウト時は TanStack Query のキャッシュを `queryClient.clear()` で消してから `/` へ移動する
- 写真は docs/api.md の手順で、署名付きURLへブラウザから直接 PUT する（Authorization は付けない）
- スマホ幅（390px）を基準にデザインする。見た目は docs/screens/*.png に合わせる
- スタイルは Tailwind CSS。色・フォント・角丸・影は `src/index.css` の `@theme` のトークンを使い、色コードを直接書かない。フォントは `@fontsource` で読み込む（CDN は使わない）
- React Router は v8。`react-router` から import する（`react-router-dom` は使わない）
- TypeScript は 6.0 系のまま。typescript-eslint が 7 に対応するまで上げない（docs/decisions.md #27）
- Cognito の ID は `VITE_USER_POOL_ID`・`VITE_USER_POOL_CLIENT_ID`（compose がルートの `.env` から渡す）。本番ではビルド時に埋め込まれるので、環境ごとにイメージをビルドする
- nginx（本番）は docs/architecture.md のとおり。`/api/` は nginx では扱わない（ALB が振り分ける）

## テスト（Vitest + Testing Library）
- テストファイルは対象の隣に `*.test.tsx`。共通の設定は `src/test/setup.ts`
- 画面のテストは `src/test/renderRoute.tsx` の `renderRoute('/...')`（`createMemoryRouter(routes)` ＋ QueryClient）で URL を指定して描画する（例: `src/routes.test.tsx`）
- `aws-amplify/auth` は `vi.mock('aws-amplify/auth')` でモックする。モックはテストごとに `src/test/setup.ts` でリセットされるので、戻り値は各テスト（`beforeEach`）で決める
- 要素はロールやラベルで取得する（`getByRole`・`getByLabelText`）。部品はラベル・`aria-*` を付けて作る

## コマンド
- テスト1件: `docker compose exec frontend npx vitest run src/routes.test.tsx`
- `node_modules` はコンテナを作り直しても古いまま残る（匿名ボリューム）。package.json が変わったら `docker compose exec frontend npm ci`
