# frontend（React + Vite + TypeScript）

## 構成
- `src/pages/` 画面（1画面1ファイル。ファイル名は docs/screens.md の画面IDに合わせる）
- `src/components/` 複数の画面で使う部品
- `src/api/` APIを呼ぶ関数。画面から `fetch` を直接呼ばない
  - `src/api/client.ts` の `apiFetch()` が `fetchAuthSession()` でトークンを取得し、`Authorization` ヘッダーを付ける
- `src/auth/` Amplify（Cognito）関連。`RequireAuth`（認証が必要な画面のガード）と `ensureProfile()`
- `src/routes.tsx` ルーティング。URLは docs/screens.md のとおり

## 決まりごと
- サーバーのデータ取得・更新は TanStack Query を使う（`useQuery` / `useMutation`）
- 一覧の並び順とページ番号は画面のURLのクエリ（`?sort=new&page=1`）で持つ。リロードしても状態が保たれるように
- フォームは `<form onSubmit>` で、`e.preventDefault()` してから `apiFetch` で JSON を送る
- 入力チェックは画面でも行うが、最終的な判定はAPIの400レスポンス（`{errors: {項目名: メッセージ}}`）を項目ごとに表示する
- `dangerouslySetInnerHTML` は使わない（感想などの入力値を表示するため）
- ログアウト時は TanStack Query のキャッシュを `queryClient.clear()` で消してから `/` へ移動する
- スマホ幅（390px）を基準にデザインする。見た目は docs/screens/*.png に合わせる
- スタイルは Tailwind CSS（v4）。色・フォント・角丸・影は `src/index.css` の `@theme` のトークン（`bg-primary`、`text-ink`、`border-line`、`font-heading`、`rounded-card` など）を使い、色コードを直接書かない
- 共通部品（`src/components/`）: `Button`（primary / secondary / danger）、`TextField`、`PasswordField`、`BackButton`、`AppLogo`、`PageLayout`。画面ではまずこれを使う
- `src/pages/DesignPreview.tsx` は 0章の確認用の仮画面。1章で `/` を Start 画面にしたら削除する

## バージョン・ツールの注意
- TypeScript は 6.0 系に固定（`~6.0`）。typescript-eslint が 7 に未対応のため。7 に上げるのは typescript-eslint の対応を確認してから
- リンターは ESLint（`eslint.config.js`）。今の Vite のテンプレートは oxlint を入れるが、roadmap に合わせて ESLint にしている。`dangerouslySetInnerHTML` は ESLint のルールでエラーにしている
- React Router は v8。`createBrowserRouter`・`RouterProvider`・`Link` などは `react-router` から import する（`react-router-dom` は使わない）
- フォントは `@fontsource`（Zen Maru Gothic / Zen Kaku Gothic New）を `src/index.css` で読み込む（外部の CDN は使わない）

## テスト（Vitest + Testing Library）
- テストファイルは対象の隣に `*.test.tsx`。共通の設定は `src/test/setup.ts`（jest-dom のマッチャー、テストごとの cleanup）
- 画面のテストは `createMemoryRouter(routes, { initialEntries: ['/...'] })` で URL を指定して描画する（`src/routes.test.tsx` が例）
- 要素はロールやラベルで取得する（`getByRole`・`getByLabelText`）。部品はラベル・`aria-*` を付けて作る

## コンテナの注意
- `node_modules` は匿名ボリュームにあり、コンテナを作り直しても古いまま残る（`-V` を付けても残ることを確認した）。package.json が変わったら `docker compose exec frontend npm ci`（または `docker compose rm -sfv frontend` の後に `docker compose up -d frontend`）
- dev コンテナは node ユーザー（UID 1000）で動くので、`npm install` で更新される package.json・package-lock.json はホストのユーザーの持ち物になる

## 写真アップロードの手順（docs/api.md の写真関連）
1. ファイル選択時に `POST /api/photos/upload-url` → `{photoId, uploadUrl}`
2. `fetch(uploadUrl, {method: "PUT", headers: {"Content-Type": file.type}, body: file})`（S3へ直接。Authorizationは付けない）
3. `POST /api/photos/{id}/complete`
4. 投稿時に `photoIds`（表示順。先頭がサムネイル）を送る

## 本番用コンテナ（nginx）
- `Dockerfile` は1つで、ステージを分ける：`dev`（Vite の開発サーバー）、`build`（`npm ci && npm run build`）、`prod`（`dist/` を nginx にコピー）
- `nginx.conf`（0章では try_files と /healthz だけ。キャッシュの設定は roadmap 5章で追加する）
  - `try_files $uri /index.html;`（React Router の画面URLで再読み込みしても表示できるように）
  - `index.html` は `Cache-Control: no-cache`、`/assets/`（ハッシュ付き）は長期キャッシュ
  - `/healthz` で 200 を返す（ALB のヘルスチェック用）
  - `/api/` は nginx では扱わない（ALB が Spring へ振り分ける）
- 環境変数（Cognito の ID）はビルド時に埋め込まれる。環境ごとにイメージをビルドする

## コマンド（すべてコンテナ内で実行。ホストで npm を使わない）
- 起動: ルートで `docker compose up -d`（frontend サービスが `npm run dev -- --host 0.0.0.0` を実行）
- 確認: `docker compose exec frontend npm run lint && docker compose exec frontend npm run typecheck && docker compose exec frontend npm test`
- パッケージ追加: `docker compose exec frontend npm install <名前>`
- テスト1件: `docker compose exec frontend npx vitest run src/pages/RecordList.test.tsx`

## 開発サーバーの設定（vite.config.ts）
- `server.host: true`、`server.port: 5173`
- `server.proxy['/api']` の転送先は `process.env.API_PROXY_TARGET ?? 'http://localhost:8080'`（compose では `http://backend:8080`）
- `server.watch.usePolling: true`（コンテナのマウントで変更を検知するため）

## 環境変数
- ルートの `.env` の `USER_POOL_ID`・`USER_POOL_CLIENT_ID` を、compose が `VITE_USER_POOL_ID`・`VITE_USER_POOL_CLIENT_ID` として frontend コンテナに渡す
