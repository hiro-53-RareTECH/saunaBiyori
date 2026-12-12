# サウナ日和（サウナ記録アプリ）

サウナに行った記録（施設名・訪問日・写真・評価・感想）を残すWebアプリ。
React（SPA、CSR）＋ Spring Boot（REST API）＋ Amazon Cognito（認証）で作り、AWSの ECS on Fargate にデプロイする。
本番では nginx コンテナ（Reactのビルド成果物）と Spring コンテナを ALB の後ろで動かす（docs/architecture.md）。

## リポジトリ構成
- `frontend/` React + Vite + TypeScript（詳細は frontend/CLAUDE.md）
- `backend/` Spring Boot + PostgreSQL（詳細は backend/CLAUDE.md）
- `infra/` AWS CDK（TypeScript）（詳細は infra/CLAUDE.md）
- `docs/` 仕様。実装の前に該当するものを読むこと
  - `docs/api.md` API仕様（URL・メソッド・リクエスト・レスポンス）※正
  - `docs/er.md` テーブル定義 ※正
  - `docs/screens.md` 画面一覧・画面遷移・画面ごとの使用API
  - `docs/screens/*.png` 画面デザインのスクリーンショット
  - `docs/architecture.md` AWS構成（図は `docs/aws/aws-architecture.drawio`）
  - `docs/decisions.md` 設計上の決定事項とその理由
  - `docs/roadmap.md` 実装の順番と進捗

## よく使うコマンド
- ローカルのDB・S3互換ストレージ起動: `docker compose up -d`
- フロント起動: `cd frontend && npm run dev`（http://localhost:5173、`/api` はViteのproxyでSpringへ）
- フロント確認: `cd frontend && npm run lint && npm run typecheck && npm test`
- バック起動: `cd backend && ./gradlew bootRun --args='--spring.profiles.active=local'`
- バック確認: `cd backend && ./gradlew test`
- バックのテスト1件だけ: `cd backend && ./gradlew test --tests '*SaunaRecordControllerTest'`
- 本番と同じコンテナで確認: `docker compose --profile prod-like up --build`（nginx + Spring）
- インフラ差分確認: `cd infra && npx cdk diff -c env=dev`

## 全体の決まりごと
- 仕様は `docs/api.md` と `docs/er.md` が正。実装と食い違ったら、勝手にどちらかを変えずに確認すること。仕様を変えたときはdocsも同じ変更で更新する
- 認証はCognito。ログイン・新規登録・パスワード関連はReactからAmplify（`aws-amplify/auth`）で直接Cognitoを呼ぶ。Springにログイン用のAPIは作らない
- `/api/*` は `Authorization: Bearer <アクセストークン>` 付きで呼ぶ。本番では ALB が JWT を検証してから Spring に転送し、Spring でも同じ検証をする（ローカルには ALB がないため）。セッション・Cookie・CSRFトークンは使わない
- ユーザーの特定はトークンの `sub` → `users.cognito_sub`。URLやリクエストボディのユーザーIDは使わない
- 他人のデータを触れないよう、記録・写真の取得は必ず「id かつ user_id」で絞る。他人の記録は404を返す
- 画像はS3の署名付きURLで、ブラウザからS3へ直接PUTする。バイナリをSpringに通さない。DBにはURLではなくS3キーを保存する
- 画面のURL（React Router）とAPIのURL（`/api/...`）は別物
- JSONのキーはcamelCase、DBの列はsnake_case
- 秘密情報（パスワード・キー・`.env`）をコミットしない。設定値は `.env.example` にキー名だけ書く

## 作業の進め方
- 新しい機能は、Plan Modeで計画を出してから実装する
- 1つの機能は「DB → API → 画面 → テスト」の縦切りで完成させる（`docs/roadmap.md` の単位）
- 終わったら上の確認コマンドを実行し、結果を報告する。失敗を残したまま「完了」としない
- 機能が終わったら `docs/roadmap.md` のチェックを更新する
- コミットメッセージは日本語で、1行目に要約（例: `サウナ記録一覧APIを追加`）

## 注意（ハマりどころ）
- Cognitoのアクセストークンには email が入っていない。メールアドレスは画面側で `fetchUserAttributes()` から取る
- 初回ログイン時は users に行がない。`GET /api/profile` が404なら、Reactが `POST /api/profile` で作成する
- サムネイルは `sauna_photos.sort_order = 0` の写真。専用の列はない
- `updated_at` はPostgreSQLで自動更新されないので、JPAの `@UpdateTimestamp` で更新する
