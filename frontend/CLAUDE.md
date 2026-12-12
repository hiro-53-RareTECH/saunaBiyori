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

## 写真アップロードの手順（docs/api.md の写真関連）
1. ファイル選択時に `POST /api/photos/upload-url` → `{photoId, uploadUrl}`
2. `fetch(uploadUrl, {method: "PUT", headers: {"Content-Type": file.type}, body: file})`（S3へ直接。Authorizationは付けない）
3. `POST /api/photos/{id}/complete`
4. 投稿時に `photoIds`（表示順。先頭がサムネイル）を送る

## 本番用コンテナ（nginx）
- `Dockerfile` はマルチステージ：`node` イメージで `npm ci && npm run build` → `dist/` を `nginx` イメージにコピー
- `nginx.conf`
  - `try_files $uri /index.html;`（React Router の画面URLで再読み込みしても表示できるように）
  - `index.html` は `Cache-Control: no-cache`、`/assets/`（ハッシュ付き）は長期キャッシュ
  - `/healthz` で 200 を返す（ALB のヘルスチェック用）
  - `/api/` は nginx では扱わない（ALB が Spring へ振り分ける）
- 環境変数（Cognito の ID）はビルド時に埋め込まれる。環境ごとにイメージをビルドする

## コマンド
- 起動: `npm run dev`
- 確認: `npm run lint && npm run typecheck && npm test`
- テスト1件: `npx vitest run src/pages/RecordList.test.tsx`

## 環境変数（`.env.local`、キー名は `.env.example`）
- `VITE_USER_POOL_ID`, `VITE_USER_POOL_CLIENT_ID`
