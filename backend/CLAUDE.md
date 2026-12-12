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

## コマンド
- 起動: `./gradlew bootRun --args='--spring.profiles.active=local'`（先にルートで `docker compose up -d`）
- テスト: `./gradlew test`
- テスト1件: `./gradlew test --tests '*SaunaRecordServiceTest'`

## テスト
- Repository/DBが絡むテストは Testcontainers（PostgreSQL）を使う。H2は使わない（PostgreSQL固有の型・制約があるため）
- Controllerのテストは `@WebMvcTest` ＋ `jwt()`（spring-security-test）で認証済みリクエストを作る
- 「他人の記録にアクセスすると404」のテストを機能ごとに必ず書く
