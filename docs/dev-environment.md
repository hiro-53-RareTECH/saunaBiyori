# 開発環境（Docker コンテナ）

開発もレビューも、すべて Docker コンテナで動かす。ホストに必要なのは Docker と Git だけ。
Java・Node のバージョンは Dockerfile で固定する（ホストにインストールされているバージョンは使わない）。

## 起動（レビュー者向けの手順は README.md）
```
cp .env.example .env        # Cognito の dev 用 ID を記入（1章の認証から必要。0章の範囲は .env がなくても動く）
docker compose up --build   # 初回はイメージ作成と依存ライブラリのダウンロードに数分かかる
```
- 画面: http://localhost:5173
- API: http://localhost:8080（ヘルスチェック: /actuator/health）
- S3 互換ストレージ（SeaweedFS）の API: http://localhost:9000（管理画面は公開しない。中身は下の「よく使うコマンド」の aws-cli で見る）

compose.yaml の値には既定値（`${VAR:-既定値}`）を付けているので、`.env` がなくても起動できる。

## サービス（compose.yaml）

| サービス | イメージ | ポート | 内容 |
|---|---|---|---|
| db | postgres（バージョン固定） | 5432 | 開発用DB `sauna` と テスト用DB `sauna_test`（`docker/db/init/` の初期化スクリプトで作成） |
| s3 | SeaweedFS（`weed mini`） | 9000（S3 API） | S3 互換ストレージ。アクセスキーは環境変数（`S3_ACCESS_KEY`・`S3_SECRET_KEY`）で設定 |
| s3-init | amazon/aws-cli | なし | 起動時にバケット（`S3_BUCKET`）を作り、CORS（`docker/s3/cors.json`）を設定して終了（`docker/s3/init.sh`） |
| backend | `backend/Dockerfile` の `dev` ステージ | 8080 | `./gradlew bootRun`（profile: local）。ソースをマウント |
| frontend | `frontend/Dockerfile` の `dev` ステージ | 5173 | `npm run dev -- --host 0.0.0.0`。ソースをマウント |

- サービス名は製品名に依存しない `s3` にしている（ツールを替えても Spring の設定や docs を変えずに済むように。docs/decisions.md #24）
- 起動順: db・s3 が healthy、s3-init が完了してから backend、backend が healthy になってから frontend（`depends_on` + `healthcheck`）
- データは名前付きボリュームに保存（db-data、s3-data）。消したいときは `docker compose down -v`
- 依存ライブラリはボリュームにキャッシュ（Gradle: gradle-cache、npm: frontend の `node_modules` を匿名ボリュームに。backend の `build`・`.gradle` も匿名ボリューム）
- `docker/db/init/` のスクリプトは db-data が空のとき（初回）だけ実行される。変えたら `docker compose down -v` でやり直す
- PostgreSQL 18 のイメージはデータを `/var/lib/postgresql/18/docker` に置く。ボリュームは 17 以前の `/var/lib/postgresql/data` ではなく、親の `/var/lib/postgresql` にマウントする
- 起動にかかる時間: 初回（または `down -v` の後）は数分（Gradle・npm のダウンロード）。backend の healthcheck は `start_period: 300s` にしている。2回目以降は1分ほど

## Dockerfile（1つのファイルに開発用と本番用のステージ）

| ファイル | ステージ | 用途 |
|---|---|---|
| frontend/Dockerfile | `dev` | Node（LTS）。Vite の開発サーバー |
| | `build` | `npm ci && npm run build` |
| | `prod` | nginx。`build` の `dist/` をコピー（本番・ECS で使う） |
| backend/Dockerfile | `dev` | JDK（LTS）。`./gradlew bootRun` |
| | `build` | `./gradlew bootJar` |
| | `prod` | JRE（LTS）。`build` の jar を実行（本番・ECS で使う） |

## prod-like プロファイル（本番と同じイメージで確認）
`docker compose --profile prod-like up --build` → http://localhost:8081

| サービス | 内容 |
|---|---|
| backend-prod | `backend/Dockerfile` の `prod` ステージ（JRE で jar を実行）。ホストにポートを公開しない |
| frontend-prod | `frontend/Dockerfile` の `prod` ステージ（nginx）。ホストにポートを公開しない |
| alb | 本番の ALB の代わりの nginx（`docker/alb/nginx.conf`）。`/api/*` → backend-prod、それ以外 → frontend-prod。8081 番 |

- 本番の nginx（`frontend/nginx.conf`）は `/api/` を扱わないため、ALB の振り分けを alb サービスで再現する（docs/decisions.md #25）。JWT の検証はしない（Spring でも検証しているため）
- 通常のサービス（db・s3 など）も一緒に起動する

## コンテナならではの設定（ハマりどころ）
- **Vite の proxy**: `/api` の転送先は環境変数（`API_PROXY_TARGET`）で指定する。コンテナでは `http://backend:8080`、指定がなければ `http://localhost:8080`
- **ファイル変更の検知**: Mac・Windows のマウントでは変更が伝わらないことがあるので、Vite は `server.watch.usePolling: true`
- **Spring の再読み込み**: Spring Boot DevTools を入れ、コードを変えたら `docker compose restart backend`（またはコンテナ内で `./gradlew classes`）
- **署名付きURLのホスト名**: Spring から S3 互換ストレージへは `http://s3:9000`（コンテナ間）だが、ブラウザは `s3` という名前を解決できない。署名付きURLは公開用のエンドポイント `http://localhost:9000` で作る（設定を `S3_ENDPOINT` と `S3_PUBLIC_ENDPOINT` に分ける）。署名にはホスト名が含まれるので、コンテナ内のポートもホストと同じ 9000 にしている
- **テストの S3**: backend のテストはコンテナ内で動くので、署名付きURLも `http://s3:9000`（`TEST_S3_ENDPOINT`）で作り、テストから実際に PUT する。CI は services の SeaweedFS で 8333 番（decisions #57）
- **AWS の認証情報は不要**: ローカルの S3 は SeaweedFS（キーはローカル専用のダミー値）。Cognito は dev 用ユーザープールを使う（ID は公開されても問題ない値なので `.env` に記入。シークレットは不要）
- **CORS**: ブラウザから署名付きURLで PUT するため、バケットに CORS（`http://localhost:5173` と prod-like の `http://localhost:8081`、GET・PUT）を設定している。本番も CDK でバケットに CORS を設定するので、同じ仕組み。`docker/s3/cors.json` を変えたら `docker compose up -d s3-init` で設定し直す（オリジン・メソッドを増やすときはここと infra の両方を変える）
- **ファイルの持ち主**: frontend・backend の dev コンテナは UID 1000 の一般ユーザーで動く（`npm install` で更新される package.json などが root の持ち物にならないように）。ホストの UID が 1000 でない Linux では、マウントしたディレクトリに書き込めないことがある
- **root の空のフォルダ**: 匿名ボリュームのマウント先として、Docker がホストに `frontend/node_modules`・`backend/build`・`backend/.gradle` を空のまま（root の持ち物で）作る。中身はコンテナ内にあり、Git の対象外。消したいときは `docker compose down -v` のあと `sudo rm -rf` で
- **node_modules が古いまま残る**: frontend の `node_modules` は匿名ボリュームなので、コンテナを作り直しても前の中身が残る（`up --build`・`--force-recreate`・`--renew-anon-volumes`（`-V`）でも残ることを Docker Compose v2.36 で確認）。package.json が変わったら `docker compose exec frontend npm ci`、または `docker compose rm -sfv frontend` → `docker compose up -d frontend`
- **Gradle のロック**: backend の起動中（healthy になる前）に別の `./gradlew` を実行すると、Gradle のキャッシュのロックを取り合って bootRun が失敗する。`docker compose ps` で healthy を確認してから実行する。失敗したら `docker compose up -d` でもう一度起動する
- **Cognito のメールが届かない**: dev は Cognito の既定の送信機能（送信元 `no-reply@verificationemail.com`、1日50通まで。decisions #38）で、迷惑メールフォルダに入ることが多い。それでも見つからなければ、Cognito が送信処理をしたかを CloudTrail で確かめる（`aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventSource,AttributeValue=cognito-idp.amazonaws.com`。`ForgotPassword` などがエラーなしなら、Cognito 側は送信済み）
- **エディタの補完**: `node_modules` と Gradle のキャッシュはコンテナ内にある。エディタで型補完を使いたいときは、VS Code の Dev Containers でコンテナに接続するか、ホストでも `npm ci` する

## よく使うコマンド
| やりたいこと | コマンド |
|---|---|
| 全部起動 | `docker compose up -d --build` |
| ログを見る | `docker compose logs -f backend` |
| バックのテスト | `docker compose exec backend ./gradlew test` |
| バックのテスト1件 | `docker compose exec backend ./gradlew test --tests '*SaunaRecordControllerTest'` |
| フロントの確認 | `docker compose exec frontend npm run lint && docker compose exec frontend npm run typecheck && docker compose exec frontend npm test` |
| パッケージ追加 | `docker compose exec frontend npm install <パッケージ>`（package.json と package-lock.json がホストに反映される） |
| package.json が変わった（pull 後など） | `docker compose exec frontend npm ci` |
| 状態の確認 | `docker compose ps`（db・s3・backend が healthy、s3-init が Exited (0) なら正常） |
| 最初からやり直す | `docker compose down -v && docker compose up -d --build` |
| DB に接続 | `docker compose exec db psql -U sauna sauna` |
| S3 の中身を見る | `docker compose run --rm --entrypoint aws s3-init --endpoint-url http://s3:9000 s3 ls s3://sauna-photos --recursive` |
| 使われなかった写真の定期削除 | ローカルは1分ごとに、作成から10分たった PENDING・記録に紐づいていない写真を消す（本番の既定は24時間ごと・24時間）。`.env` の `PHOTO_CLEANUP_INTERVAL`・`PHOTO_CLEANUP_RETENTION`（例 `PT5M`）で変え、`docker compose up -d backend`。動いたかは `docker compose logs backend \| grep 使われなかった写真` |
| 本番と同じイメージで確認 | `docker compose --profile prod-like up --build`（http://localhost:8081） |
| 止める | `docker compose down`（データも消す: `down -v`） |
