# 開発環境（Docker コンテナ）

開発もレビューも、すべて Docker コンテナで動かす。ホストに必要なのは Docker と Git だけ。
Java・Node のバージョンは Dockerfile で固定する（ホストにインストールされているバージョンは使わない）。

## 起動（レビュー者向けの手順は README.md）
```
cp .env.example .env        # Cognito の dev 用 ID を記入
docker compose up --build   # 初回はイメージ作成に数分かかる
```
- 画面: http://localhost:5173
- API: http://localhost:8080（ヘルスチェック: /actuator/health）
- MinIO の管理画面: http://localhost:9001

## サービス（compose.yaml）

| サービス | イメージ | ポート | 内容 |
|---|---|---|---|
| db | postgres（バージョン固定） | 5432 | 開発用DB `sauna` と テスト用DB `sauna_test`（初期化スクリプトで作成） |
| minio | minio | 9000（API）、9001（管理画面） | S3 互換ストレージ |
| minio-init | minio/mc | なし | 起動時にバケットを作成して終了 |
| backend | `backend/Dockerfile` の `dev` ステージ | 8080 | `./gradlew bootRun`（profile: local）。ソースをマウント |
| frontend | `frontend/Dockerfile` の `dev` ステージ | 5173 | `npm run dev -- --host 0.0.0.0`。ソースをマウント |

- 起動順: db・minio が healthy になってから backend、backend の後に frontend（`depends_on` + `healthcheck`）
- データは名前付きボリュームに保存（db-data、minio-data）。消したいときは `docker compose down -v`
- 依存ライブラリはボリュームにキャッシュ（Gradle: gradle-cache、npm: frontend の `node_modules` を匿名ボリュームに）

## Dockerfile（1つのファイルに開発用と本番用のステージ）

| ファイル | ステージ | 用途 |
|---|---|---|
| frontend/Dockerfile | `dev` | Node（LTS）。Vite の開発サーバー |
| | `build` | `npm ci && npm run build` |
| | `prod` | nginx。`build` の `dist/` をコピー（本番・ECS で使う） |
| backend/Dockerfile | `dev` | JDK（LTS）。`./gradlew bootRun` |
| | `build` | `./gradlew bootJar` |
| | `prod` | JRE（LTS）。`build` の jar を実行（本番・ECS で使う） |

本番と同じイメージで確認: `docker compose --profile prod-like up --build`（frontend・backend の `prod` ステージ。nginx は http://localhost:8081）

## コンテナならではの設定（ハマりどころ）
- **Vite の proxy**: `/api` の転送先は環境変数（`API_PROXY_TARGET`）で指定する。コンテナでは `http://backend:8080`、指定がなければ `http://localhost:8080`
- **ファイル変更の検知**: Mac・Windows のマウントでは変更が伝わらないことがあるので、Vite は `server.watch.usePolling: true`
- **Spring の再読み込み**: Spring Boot DevTools を入れ、コードを変えたら `docker compose restart backend`（またはコンテナ内で `./gradlew classes`）
- **署名付きURLのホスト名**: Spring から MinIO へは `http://minio:9000`（コンテナ間）だが、ブラウザは `minio` という名前を解決できない。署名付きURLは公開用のエンドポイント `http://localhost:9000` で作る（設定を `S3_ENDPOINT` と `S3_PUBLIC_ENDPOINT` に分ける）
- **AWS の認証情報は不要**: ローカルの S3 は MinIO。Cognito は dev 用ユーザープールを使う（ID は公開されても問題ない値なので `.env` に記入。シークレットは不要）
- **エディタの補完**: `node_modules` と Gradle のキャッシュはコンテナ内にある。エディタで型補完を使いたいときは、VS Code の Dev Containers でコンテナに接続するか、ホストでも `npm ci` する

## よく使うコマンド
| やりたいこと | コマンド |
|---|---|
| 全部起動 | `docker compose up -d --build` |
| ログを見る | `docker compose logs -f backend` |
| バックのテスト | `docker compose exec backend ./gradlew test` |
| バックのテスト1件 | `docker compose exec backend ./gradlew test --tests '*SaunaRecordServiceTest'` |
| フロントの確認 | `docker compose exec frontend npm run lint && docker compose exec frontend npm run typecheck && docker compose exec frontend npm test` |
| パッケージ追加 | `docker compose exec frontend npm install <パッケージ>`（package.json と package-lock.json がホストに反映される） |
| DB に接続 | `docker compose exec db psql -U sauna sauna` |
| 止める | `docker compose down`（データも消す: `down -v`） |
