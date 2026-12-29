# backend（Spring Boot + PostgreSQL）

## 構成（パッケージは機能ごと。まだないものは、作るときにこの名前で作る）
- `auth/` JWTの検証設定（SecurityConfig）、`CurrentUserResolver`（sub → User）
- `profile/` `record/` `photo/` 各機能の Controller / Service / Repository / DTO / Entity。使われなかった写真の定期削除は `photo/PhotoCleanupService`（起動は `PhotoCleanupScheduler` の `@Scheduled`。docs/decisions.md #60）
- `storage/` S3の署名付きURL発行・存在確認・削除（`StorageService`: `presignPut`・`presignGet`・`head`・`deleteAfterCommit`）。S3 は必ずここを通す（写真もプロフィール画像も。docs/decisions.md #61）
- `common/` 例外とエラーレスポンス（`@RestControllerAdvice`）、`ClockConfig`（日本時間の `Clock`。「今日」は `LocalDate.now(clock)` で求め、テストでは固定した Clock に差し替える）
- DBマイグレーション: `src/main/resources/db/migration/`（ルールは `.claude/rules/db-migration.md`）

## 決まりごと
- JPAの `ddl-auto` は `validate`。テーブルはFlywayだけで作る
- `updated_at` はPostgreSQLで自動更新されないので、JPAの `@UpdateTimestamp` で更新する
- Controllerは薄く。処理はServiceに書き、`@Transactional` はServiceに付ける
- リクエストはDTO（record）で受け取り、`@Valid` で入力チェックする。Entityを直接返さない
- ログイン中のユーザーは `@AuthenticationPrincipal Jwt jwt` → `CurrentUserResolver.require(jwt)` で取得する（users に行がなければ 403）。`find(jwt)` は /api/profile 用
- 記録・写真の検索は必ず `findByIdAndUserId` のように user_id で絞る。見つからなければ404（403にしない）
- 並び替えは決めた値（new/old/rating/favorite）だけを受け付ける。最後に id で並べて順番を確定させる
- エラーレスポンスは `{ "message": "...", "errors": { "項目名": "メッセージ" } }`（errors は入力エラーのときだけ）。`common/` の `ApiException` の子（`NotFoundException` など。項目のエラーは `BadRequestException(項目名, メッセージ)`）を投げれば `GlobalExceptionHandler` がこの形で返す。401・403 は Security のフィルターで起きるので `auth/JsonSecurityErrorHandler` が返す
- S3のキーはサーバーで決める（写真 `users/{userId}/photos/{UUID}.{ext}`、プロフィール画像 `users/{userId}/profile/{UUID}.{ext}`）。クライアントから受け取ったキーは、プレフィックスだけでなく形全体を確認してから使う（`../` 対策。docs/decisions.md #62）
- 記録や写真を削除したら、S3のオブジェクトも削除する（`deleteAfterCommit` で DB のコミット後に。失敗は ERROR ログだけで API はエラーにしない）
- アップロードされたファイルのサイズ・Content-Type は、ブラウザの申告ではなく S3 の `head` で確かめる（Content-Length は署名しないため。docs/decisions.md #57・#61）
- S3 は `S3_ENDPOINT`（Spring から）と `S3_PUBLIC_ENDPOINT`（署名付きURL用）を分けて使い、パス形式（`forcePathStyle`）でアクセスする。本番ではどちらも未設定で AWS の標準のエンドポイント（docs/dev-environment.md）

## JWT検証
- `spring.security.oauth2.resourceserver.jwt.issuer-uri` にユーザープールのURL（環境変数 `USER_POOL_ID` から組み立てる）。`app.cognito.client-id` は `USER_POOL_CLIENT_ID`
- `JwtDecoder` は issuer-uri からの自動設定ではなく JWKS の URL から作る。起動時に Cognito へ通信しないので、`.env` なしでも起動し、テストもネットワークなしで動く（docs/decisions.md #40）
- 標準の検証に加えて `token_use == "access"` と `client_id` の一致を確認する（`JwtDecoder` のBean）
- CSRFは無効、セッションは `STATELESS`
- `/actuator/health` は認証なしで公開する（ALB のヘルスチェック用。`/api` の外に置く）

## AWS上で動かすときの注意（docs/architecture.md）
- ログは標準出力に出す（awslogs → CloudWatch Logs）。ファイルに書かない
- AWS では `SPRING_PROFILES_ACTIVE=aws`（`application-aws.yml`）で動かし、`DB_HOST` と `DB_SECRET_ARN` を渡す。ローカルの `DB_URL`・`DB_USERNAME`・`DB_PASSWORD` は使わない
- DBの認証情報は Secrets Manager で自動ローテーションされる。AWS Advanced JDBC Wrapper がシークレットを読み、認証に失敗したら取り直す（docs/decisions.md #78。テストは `common/DatabaseSecretRotationTest`）

## Spring Boot 4 の注意
- スターターは機能ごと（`spring-boot-starter-webmvc` など）で、テスト用も機能ごとに `-test` がある
- プロパティ名・アノテーションのパッケージが 3 系から変わったものがある（例: `server.error.*` → `spring.web.error.*`）。設定が効かないときは 4 系の名前を確認する

## コマンド
- コードや依存（`build.gradle.kts`）を変えたら: `docker compose restart backend`
- テスト1件: `docker compose exec backend ./gradlew test --tests '*SaunaRecordControllerTest'`
- テストの件数は `build/test-results/test/*.xml` で確認する（成功時は表示されない）

## テスト
- DB を使うテストは `@ActiveProfiles("test")` を付け、compose の db のテスト用DB `sauna_test` に接続する（接続先は `TEST_DB_URL`）。Testcontainers・H2 は使わない
- sauna_test のデータはテストの間で消えない。作ったデータは `@Transactional` などで片付ける
- 認証済みリクエストは `jwt()`（spring-security-test）で作る。sub は UUID にする（`jwt().jwt(j -> j.subject(UUID.randomUUID().toString()))`）
- DB の状態に依存する API のテストは `@SpringBootTest` ＋ `@AutoConfigureMockMvc` ＋ `jwt()` ＋ `@Transactional`（sauna_test）。DB を使わないテスト（入力チェックだけなど）は `@WebMvcTest` でもよい
- `jwt()` は `JwtDecoder` を通らないので、token_use・client_id の確認は `CognitoAccessTokenValidatorTest`（検証ロジックの単体テスト）で行う
- 「他人の記録にアクセスすると404」のテストを機能ごとに必ず書く。更新・削除は、相手のデータが変わっていない（消えていない）ことも確かめる
- S3 を使うテストもモックにせず、compose の s3 のテスト用バケット（`sauna-photos-test`。テストの開始時に無ければ作る）を使う。接続先は `TEST_S3_ENDPOINT`（既定 `http://s3:9000`。署名付きURLもこのホストで作り、テストから実際に PUT する）。テストで置いたオブジェクトは後で削除する
- 何度呼んでも同じ結果になる API（お気に入りなど）は、2回続けて呼ぶテストを書く
