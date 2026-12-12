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
  - `docs/dev-environment.md` 開発環境（docker compose のサービス、Dockerfile のステージ）
  - `docs/architecture.md` AWS構成（図は `docs/aws/aws-architecture.drawio`）
- `README.md` レビュー者向けの起動手順。起動方法を変えたら README も更新する
  - `docs/decisions.md` 設計上の決定事項とその理由
  - `docs/roadmap.md` 実装の順番と進捗

## バージョン（2026-12 に決定。変えるときは Dockerfile・compose.yaml・この表を同時に更新する）
| 対象 | バージョン | 固定している場所 |
|---|---|---|
| Java | 25（Eclipse Temurin、LTS） | `backend/Dockerfile`（`eclipse-temurin:25.0.5.1_2-jdk-noble` / `-jre-noble`）、`build.gradle.kts` の toolchain |
| Spring Boot | 4.2.0 | `backend/build.gradle.kts` |
| Gradle | 9.9.4 | `backend/gradle/wrapper/gradle-wrapper.properties` |
| Node.js | 26（Active LTS） | `frontend/Dockerfile`（`node:26.15.0-trixie-slim`） |
| TypeScript | 6.0 系（typescript-eslint が 7 に未対応のため） | `frontend/package.json` |
| React / Vite / Tailwind CSS | 19 / 8 / 4 | `frontend/package-lock.json` |
| PostgreSQL | 18（RDS と同じメジャーバージョン） | `compose.yaml`（`postgres:18.7-alpine3.25`） |
| nginx | 1.30（stable） | `frontend/Dockerfile`、`compose.yaml`（`nginx:1.30.9-alpine`） |
| S3 互換（ローカル） | SeaweedFS 4.57 | `compose.yaml`（`chrislusf/seaweedfs:4.57`） |
| AWS CLI（s3-init） | 2.43.7 | `compose.yaml`（`amazon/aws-cli:2.43.7`） |

イメージのタグに `latest` は使わない。

## よく使うコマンド
開発環境はすべて Docker コンテナ（docs/dev-environment.md）。Java・Node はホストのものを使わず、必ずコンテナ内で実行する。
- 全部起動: `docker compose up -d --build`（画面 http://localhost:5173、API http://localhost:8080）
- フロント確認: `docker compose exec frontend npm run lint && docker compose exec frontend npm run typecheck && docker compose exec frontend npm test`
- バック確認: `docker compose exec backend ./gradlew test`
- バックのテスト1件だけ: `docker compose exec backend ./gradlew test --tests '*SaunaRecordControllerTest'`
- パッケージ追加: `docker compose exec frontend npm install <名前>`（ホストで npm を実行しない）
- ログ: `docker compose logs -f backend`
- 本番と同じイメージで確認: `docker compose --profile prod-like up --build`（nginx + Spring の prod ステージ）
- インフラ差分確認: `cd infra && npx cdk diff -c env=dev`（infra だけはホストの Node で実行）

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
