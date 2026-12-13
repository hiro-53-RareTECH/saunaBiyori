# backend（Spring Boot + PostgreSQL）

## 構成（パッケージは機能ごと）
- `auth/` JWTの検証設定（SecurityConfig）、`CurrentUserResolver`（sub → User）
- `profile/` `record/` `photo/` 各機能の Controller / Service / Repository / DTO / Entity
- `storage/` S3の署名付きURL発行・存在確認・削除（`S3Presigner`, `S3Client`）
- `common/` 例外とエラーレスポンス（`@RestControllerAdvice`）
- DBマイグレーション: `src/main/resources/db/migration/`（Flyway。`V1__init.sql` から連番）

## 決まりごと
- テーブル定義は docs/er.md が正。DBの変更は必ず新しいFlywayファイルで行い、適用済みのファイルは編集しない
- JPAの `ddl-auto` は `validate`。テーブルはFlywayだけで作る
- Controllerは薄く。処理はServiceに書き、`@Transactional` はServiceに付ける
- リクエストはDTO（record）で受け取り、`@Valid` で入力チェックする。Entityを直接返さない
- ログイン中のユーザーは `@AuthenticationPrincipal Jwt jwt` → `CurrentUserResolver` で取得する
- 記録・写真の検索は必ず `findByIdAndUserId` のように user_id で絞る。見つからなければ404（403にしない）
- 並び替えは受け取った値をそのまま使わず、決めた値（new/old/rating/favorite）だけを受け付ける。最後に id で並べて順番を確定させる
- エラーレスポンスの形は `{ "message": "...", "errors": { "項目名": "メッセージ" } }` に統一
- S3のキーはサーバーで決める（`users/{userId}/photos/{UUID}.{ext}`）。クライアントから受け取ったキーは、自分のプレフィックスか確認してから使う
- 記録や写真を削除したら、S3のオブジェクトも削除する（DBの削除が成功した後に）

## JWT検証
- 本番では ALB が先に検証するが、Spring でも必ず検証する（ローカルには ALB がない。多層防御）
- `spring.security.oauth2.resourceserver.jwt.issuer-uri` にユーザープールのURL
- 標準の検証に加えて `token_use == "access"` と `client_id` の一致を確認する（`JwtDecoder` のBean）
- CSRFは無効、セッションは `STATELESS`
- `/actuator/health` は認証なしで公開する（ALB のヘルスチェック用。`/api` の外に置く）

## AWS上で動かすときの注意（docs/architecture.md）
- ALB の後ろで動くので `server.forward-headers-strategy=framework`
- ログは標準出力に出す（awslogs → CloudWatch Logs）。ファイルに書かない
- DBの認証情報は Secrets Manager から環境変数で渡され、自動ローテーションされる。ローテーション後も接続できるよう、AWS Advanced JDBC Wrapper の Secrets Manager プラグインなどで、認証エラー時に最新のシークレットを取り直す
- 停止シグナルで処理中のリクエストを終えてから止まるよう `server.shutdown=graceful`
- S3 へは VPC エンドポイント経由になる。リージョンは `ap-northeast-1` を明示する

## コマンド（すべてコンテナ内で実行。ホストで gradlew を使わない）
- 起動: ルートで `docker compose up -d`（backend サービスが `./gradlew bootRun` を profile `local` で実行）
- コードを変えたら: `docker compose restart backend`（DevTools を入れてあれば `docker compose exec backend ./gradlew classes` でも反映）
- テスト: `docker compose exec backend ./gradlew test`
- テスト1件: `docker compose exec backend ./gradlew test --tests '*SaunaRecordServiceTest'`

## Spring Boot 4 の注意
- スターターが機能ごとに分かれた（例: `spring-boot-starter-webmvc`、`spring-boot-starter-flyway`。テスト用は `spring-boot-starter-webmvc-test` など、機能ごとに `-test` がある）。依存を足すときは `build.gradle.kts` に書き、`docker compose restart backend`
- 一部のプロパティ名が変わった（例: エラーレスポンスは `server.error.*` ではなく `spring.web.error.*`）。効かないときは新しい名前を確認する。実際に `server.error.include-stacktrace` は効かず、`spring.web.error.include-stacktrace: never` で効いた（DevTools は既定でスタックトレースを返すため、application.yml で止めている）
- `@AutoConfigureMockMvc` は `org.springframework.boot.webmvc.test.autoconfigure` パッケージ
- start.spring.io で作り直すときは `bootVersion=4.2.0`（`4.2.0.RELEASE` を指定すると 500 エラーになる）

## Gradle の注意
- 依存ライブラリは名前付きボリューム `gradle-cache`（`/home/app/.gradle`）に置く。`build/`・`.gradle/` は匿名ボリューム（コンテナ内だけ）
- backend の起動中（healthy になる前）に別の `./gradlew` を動かすと、キャッシュのロックを取り合って bootRun が失敗する。Stop フック（`.claude/hooks/check.sh`）は起動中ならスキップする。失敗したら `docker compose up -d` でもう一度起動する

## Dockerfile
- 1つのファイルでステージを分ける：`dev`（JDK。bootRun）、`build`（bootJar）、`prod`（JRE で jar を実行。本番・ECS 用）
- Java のバージョンは Dockerfile のベースイメージと Gradle のツールチェーンで同じものにする

## ローカル（compose）の接続先
- DB: `jdbc:postgresql://db:5432/sauna`、テストは `sauna_test`
- S3（compose の `s3` サービス。中身は SeaweedFS）: Spring からは `S3_ENDPOINT=http://s3:9000`。署名付きURLは `S3_PUBLIC_ENDPOINT=http://localhost:9000` で作る（ブラウザは `s3` という名前を解決できないため）。キーは `S3_ACCESS_KEY`・`S3_SECRET_KEY`（ローカル専用）。パス形式（`forcePathStyle`）でアクセスする。本番ではどれも未設定で、AWS の標準のエンドポイントとタスクロールの認証情報を使う
- 設定は `application.yml` の `app.s3.*`（region、bucket、endpoint、public-endpoint）
- 設定ファイル: `src/main/resources/application.yml`（共通）、`application-local.yml`（compose の backend。profile `local`）、`src/test/resources/application-test.yml`（テスト。profile `test`）
- Cognito: `.env` の `USER_POOL_ID` から issuer-uri を組み立てる。AWS の認証情報は不要

## テスト
- Repository/DBが絡むテストは、compose の `db` サービスのテスト用DB `sauna_test` に接続する（コンテナの中からさらにコンテナを起動する Testcontainers は使わない）。CI では GitHub Actions の PostgreSQL サービスコンテナを使う
- H2 は使わない（PostgreSQL 固有の型・制約があるため）
- Controllerのテストは `@WebMvcTest` ＋ `jwt()`（spring-security-test）で認証済みリクエストを作る
- 「他人の記録にアクセスすると404」のテストを機能ごとに必ず書く
- DB を使うテストには `@ActiveProfiles("test")` を付ける（接続先は環境変数 `TEST_DB_URL`、既定は `jdbc:postgresql://db:5432/sauna_test`。CI では `TEST_DB_URL` を GitHub Actions のサービスコンテナに向ける）
- sauna_test のデータはテストの間で消えない。テストで作ったデータは `@Transactional`（テスト後にロールバック）などで片付け、他のテストの結果に影響させない。マイグレーションは Spring の起動時に Flyway が sauna_test にも適用する
- 結果の件数は `build/test-results/test/*.xml` で確認できる（`./gradlew test` は成功時に件数を表示しない）
