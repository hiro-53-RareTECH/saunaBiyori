# サウナ日和（サウナ記録アプリ）

サウナに行った記録（施設名・訪問日・写真・評価・感想）を残すWebアプリ。
React（SPA、CSR）＋ Spring Boot（REST API）＋ Amazon Cognito（認証）で作り、AWSの ECS on Fargate にデプロイする。
本番では nginx コンテナ（Reactのビルド成果物）と Spring コンテナを ALB の後ろで動かす（docs/architecture.md）。

## リポジトリ構成
- `frontend/` `backend/` `infra/`: それぞれの CLAUDE.md を読む
- `docs/`: 仕様。実装の前に該当するものを読むこと
  - `api.md` API仕様 ※正 / `er.md` テーブル定義 ※正
  - `screens.md` 画面一覧・遷移・使用API・画面共通の振る舞い、`screens/*.png` 画面デザイン
  - `dev-environment.md` 開発環境（compose のサービス、ハマりどころ）、`architecture.md` AWS構成
  - `decisions.md` 決定事項とその理由、docs と実装の食い違いの記録 / `roadmap.md` 実装の順番と進捗
  - `operations.md` 運用の手順（デプロイ・元に戻す・ログ・費用を下げる・片付け）
  - `git-strategy.md` ブランチ・コミット・PR・デプロイの運用
  - `handson/` 復習用の教材（仕様ではない）
- `README.md`: レビュー者向けの起動手順。起動方法を変えたら README も更新する

## バージョン（変えるときは、下の場所とこの表を同時に更新する。イメージのタグに `latest` は使わない）
| 対象 | バージョン | 固定している場所 |
|---|---|---|
| Java | 25（Temurin、LTS） | `backend/Dockerfile`、`build.gradle.kts` の toolchain、`.github/workflows/ci.yml` |
| Spring Boot / Gradle | 4.2.0 / 9.9.4 | `backend/build.gradle.kts`、`gradle-wrapper.properties` |
| Node.js | 26（LTS） | `frontend/Dockerfile`、`.github/workflows/ci.yml`、`.github/workflows/deploy.yml` |
| TypeScript | 6.0 系（7 にしない。frontend/CLAUDE.md） | `frontend/package.json` |
| React / Vite / Tailwind CSS | 19 / 8 / 4 | `frontend/package-lock.json` |
| PostgreSQL | 18（RDS と同じメジャー） | `compose.yaml`、`.github/workflows/ci.yml` |
| nginx | 1.30（stable） | `frontend/Dockerfile`、`compose.yaml` |
| S3 互換（ローカル）/ AWS CLI | SeaweedFS 4.57 / 2.43.7 | `compose.yaml` |
| AWS SDK for Java（S3・Secrets Manager） / AWS Advanced JDBC Wrapper | 2.46.7（BOM） / 4.8.0 | `backend/build.gradle.kts` |
| AWS CDK（aws-cdk-lib / CLI） | 2.279.0 / 2.1150.0（TypeScript 6.0 系、ホストの Node 22 以上） | `infra/package.json` |
| gitleaks（秘密情報のスキャン） | 8.30.1 | `.github/workflows/ci.yml` |

## よく使うコマンド
すべて Docker コンテナ内で実行する（ホストの Java・Node・npm は使わない。infra だけ例外）。ほかは docs/dev-environment.md。
- 全部起動: `docker compose up -d --build`（画面 http://localhost:5173、API http://localhost:8080）
- フロント確認: `docker compose exec frontend npm run lint && docker compose exec frontend npm run typecheck && docker compose exec frontend npm test`
- バック確認: `docker compose exec backend ./gradlew test`
- パッケージ追加: `docker compose exec frontend npm install <名前>` / package.json が変わったら（pull 後など）: `docker compose exec frontend npm ci`
- 最初からやり直す（DB・S3 のデータも消える）: `docker compose down -v && docker compose up -d --build`
- 本番と同じイメージで確認: `docker compose --profile prod-like up -d --build`（http://localhost:8081）
- インフラ確認: `cd infra && npm run build && npm test` / 差分確認: `cd infra && npx cdk diff -c env=dev -c imageTag=<SHA> -c hostedZoneId=<ID>`（値の決め方は infra/CLAUDE.md）

Claude が実行するとき:
- `docker compose exec` には `-T` を付ける（TTY がないため）
- backend が healthy になる前（初回・`down -v` 後は数分かかる）に `exec backend ./gradlew` を実行しない。bootRun が Gradle のロックの取り合いで失敗する。状態は `docker compose ps`
- backend の起動が失敗したら `docker compose up -d` で起動し直す
- PR の本文の編集は `gh pr edit` が失敗する（Projects (classic) の廃止による GraphQL のエラー）。`gh api -X PATCH repos/{owner}/{repo}/pulls/<番号> -F body=@<ファイル>` を使う
- CI の結果は `gh api repos/{owner}/{repo}/actions/runs/<ID>/jobs`（`gh run view --json jobs` はこの環境の gh では使えない）

## 全体の決まりごと
- 仕様は `docs/api.md` と `docs/er.md` が正。実装と食い違ったら、勝手にどちらかを変えずに確認すること。仕様を変えたときは docs も同じ変更で更新する
- 認証は Cognito。ログイン・新規登録・パスワード関連は React から Amplify（`aws-amplify/auth`）で直接 Cognito を呼ぶ。Spring にログイン用の API は作らない
- `/api/*` は `Authorization: Bearer <アクセストークン>` 付きで呼ぶ。JWT は ALB と Spring の両方で検証する。セッション・Cookie・CSRFトークンは使わない
- ユーザーの特定はトークンの `sub` → `users.cognito_sub`。URLやリクエストボディのユーザーIDは使わない
- 記録・写真の取得は必ず「id かつ user_id」で絞る。他人の記録は404を返す
- 画像はS3の署名付きURLで、ブラウザからS3へ直接PUTする。バイナリをSpringに通さない。DBにはURLではなくS3キーを保存する
- 画面のURL（React Router）とAPIのURL（`/api/...`）は別物
- JSONのキーはcamelCase、DBの列はsnake_case
- 秘密情報（パスワード・キー・`.env`）をコミットしない。設定値は `.env.example` にキー名とローカル専用のダミー値だけ書く
- ローカルの S3 互換ストレージは compose の `s3`（SeaweedFS）。MinIO は使わない（docs/decisions.md #24）

## 作業の進め方
- 新しい機能は、Plan Modeで計画を出してから実装する（手順はスキル `add-feature`）
- 1つの機能は「DB → API → 画面 → テスト」の縦切りで完成させる（`docs/roadmap.md` の単位）
- 終わったら上の確認コマンドを実行し、結果を報告する。失敗を残したまま「完了」としない
- 機能が終わったら `docs/roadmap.md` のチェックを更新する
- Git の運用は docs/git-strategy.md。main に直接コミットしない。作業の最初に最新の main から `feature/<内容>` ブランチを作り、動く単位でコミットする
- push と PR の作成は人間に確認してから行う。マージは人間が行う

## 注意（ハマりどころ）
- Cognitoのアクセストークンには email が入っていない。メールアドレスは画面側で `fetchUserAttributes()` から取る
- 初回ログイン時は users に行がない。`GET /api/profile` が404なら、Reactが `POST /api/profile` で作成する
