# frontend（React + Vite + TypeScript）

## 構成（まだないものは、作るときにこの名前で作る）
- `src/pages/` 画面（1画面1ファイル。ファイル名は docs/screens.md の画面IDに合わせる）
- `src/components/` 複数の画面で使う部品。画面ではまずここの部品を使う（`Button`・`FormAlert`（エラー）・`ConfirmDialog`（確認）・`RecordNotFound`・`PhotoPlaceholder`・`PhotoImage`（署名付きURLの画像。期限切れの取り直しは `useRefetchOnPhotoError`）・`PhotoPicker`（写真欄。状態とアップロードは `usePhotoUploads`）など）
- `src/api/` APIを呼ぶ関数。画面から `fetch` を直接呼ばず、`src/api/client.ts` の `apiFetch()` を通す（`fetchAuthSession()` のアクセストークンを `Authorization: Bearer` で付ける）
- `src/auth/` Amplify（Cognito）関連。`RequireAuth`（認証が必要な画面のガード）、`GuestOnly`（ログイン前の画面。ログイン済みなら /records へ）、`ensureProfile()`、`requestPasswordReset()`（未登録のメールアドレスも成功扱い）、Cognito のエラーの日本語化（`errors.ts`）
- `src/lib/` 画面に依存しない関数（`date.ts`: 日本時間の今日 `todayInTokyo()`、日付の表示。`password.ts`: 新しいパスワードの入力チェック `validateNewPassword()`。新しいパスワードの欄では必ずこれを使う）
- `src/routes.tsx` ルーティング。URLは docs/screens.md のとおり

## 決まりごと
- サーバーのデータ取得・更新は TanStack Query を使う（`useQuery` / `useMutation`）
- キャッシュのキーは 記録 `['records', id]`、一覧 `['records', 'list', sort, page]`、プロフィール `['profile']`（totalCount を含むので、記録の作成・削除のあとにも invalidate する）、Cognito の属性 `['userAttributes']`。更新したら関係するキーを invalidate する（表示中の一覧を取り直す必要がなければ `refetchType: 'none'`）
- 画面の振る舞い（履歴の置き換え、確認ダイアログ、404 の扱い、楽観的更新、エラーの出し方）は docs/screens.md の「画面共通の振る舞い」に合わせる
- 一覧の並び順とページ番号は画面のURLのクエリ（`?sort=new&page=1`）で持つ。リロードしても状態が保たれるように
- フォームは `<form onSubmit>` で、`e.preventDefault()` してから `apiFetch` で JSON を送る
- 入力チェックは画面でも行うが、最終的な判定はAPIの400レスポンス（`{errors: {項目名: メッセージ}}`）を項目ごとに表示する
- `dangerouslySetInnerHTML` は使わない（感想などの入力値を表示するため。ESLint でもエラーにしている）
- メールアドレス・パスワードの変更は Amplify から Cognito を直接呼ぶ（Spring は通さない）。メールアドレスは確認コードの確認が終わるまで元のアドレスを表示する（keepOriginal）。Cognito のエラーは `authErrorMessage` で日本語にし、同じ例外でも場面で意味が違うもの（NotAuthorizedException など）は言い換える（docs/decisions.md #63）
- ログアウト時は TanStack Query のキャッシュを `queryClient.clear()` で消してから `/` へ移動する
- 写真は docs/api.md の手順で、署名付きURLへブラウザから直接 PUT する（Authorization は付けない。`apiFetch` を通さない）。S3 の画像は `PhotoImage` で表示する（プロフィール画像も同じ。docs/decisions.md #61）
- スマホ幅（390px）を基準にデザインする。見た目は docs/screens/*.png に合わせる。タブレット・PC（Tailwind の `md`・`lg`）では `PageLayout` が枠線つきのパネルになり、幅は `width`（narrow・medium・wide）で決める。端まで広げる要素は `-mx-6 md:-mx-10`（docs/decisions.md #65）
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
- API は `vi.stubGlobal('fetch', fetchMock)` で差し替え、URL とメソッドで応答を返す偽のサーバーを書く（例: `RecordList.test.tsx` の `fakeServer`）。楽観的更新は、応答を保留している間に表示が変わることを確かめる

## コマンド
- テスト1件: `docker compose exec frontend npx vitest run src/routes.test.tsx`
- `node_modules` はコンテナを作り直しても古いまま残る（匿名ボリューム）。package.json が変わったら `docker compose exec frontend npm ci`
