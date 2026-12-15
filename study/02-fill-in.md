# コードの穴埋め（約1時間15分）

`【1】` のような空欄を埋めてください。F1〜F16 は今のリポジトリにある実際のコード（一部を省略・整形）、
F17〜F20 は **5章で書くコードの予習**です。
解いたら、F1〜F16 は実際のファイルを開いて答え合わせをしてください（ファイル名は解答に書いてあります）。

---

## F1. compose の起動順（0章）
```yaml
services:
  backend:
    depends_on:
      db:
        condition: 【1】          # db の healthcheck が成功するまで待つ
      s3-init:
        condition: 【2】          # s3-init が正常に終了するまで待つ
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8080/【3】"]
      # 初回は Gradle と依存ライブラリのダウンロードに時間がかかる
      【4】: 300s
    volumes:
      - ./backend:/app
      - gradle-cache:/home/app/.gradle
      - /app/build            # ← この行の意味は？（問い）
```
**問い**: 最後の `- /app/build` のように、ホスト側を書かないボリュームは何をしているか。

<details><summary>解答（compose.yaml）</summary>

- 【1】`service_healthy`
- 【2】`service_completed_successfully`
- 【3】`actuator/health`
- 【4】`start_period`（この時間内の失敗は unhealthy と数えない）

問い: 匿名ボリューム。`./backend` をマウントした上に `/app/build` だけ別のボリュームを重ね、ビルド結果をホストに書き出さずコンテナ内に置く（Mac・Windows のマウントは遅く、OS の違うファイルが混ざらないようにする）。frontend の `/app/node_modules` も同じ考え方。
</details>

## F2. マルチステージの Dockerfile（0章・【5章へ】）
```dockerfile
ARG JDK_IMAGE=eclipse-temurin:25.0.5.1_2-jdk-noble
ARG JRE_IMAGE=eclipse-temurin:25.0.5.1_2-jre-noble

FROM ${JDK_IMAGE} 【1】 build
WORKDIR /src
# 依存の解決を先に行い、ソースだけ変えたときは【2】を使う
COPY gradlew settings.gradle.kts build.gradle.kts ./
COPY gradle ./gradle
RUN ./gradlew dependencies --no-daemon -q > /dev/null
COPY src ./src
RUN ./gradlew bootJar --no-daemon -q && cp build/libs/*-SNAPSHOT.jar /app.jar

FROM ${JRE_IMAGE} AS prod
RUN useradd -r -u 10001 app
【3】 app
WORKDIR /app
COPY 【4】 /app.jar ./app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-XX:【5】=75", "-jar", "app.jar"]
```
**問い**: 【5】の設定は、5章の Fargate のタスクで何に効くか。

<details><summary>解答（backend/Dockerfile）</summary>

- 【1】`AS`
- 【2】（レイヤーの）キャッシュ。`build.gradle.kts` が変わらなければ、依存のダウンロードの層が再利用される
- 【3】`USER`
- 【4】`--from=build`
- 【5】`MaxRAMPercentage`

問い: JVM のヒープの上限を、コンテナに割り当てたメモリの 75% にする。Fargate のタスクのメモリ（例: 1GB）を JVM が認識し、超えて OOM で強制終了されるのを防ぐ。残りの 25% はスレッドのスタックやメタスペースなどヒープ以外の分。タスクのメモリを決めるときは、ハンズオン6で測った prod イメージの値を参考にする。
</details>

## F3. Spring Security の設定（1章）
```java
http
    // Bearer トークンだけで認証する。Cookie・セッションを使わないので CSRF 対策は不要
    .csrf(csrf -> csrf.【1】())
    .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.【2】))
    .authorizeHttpRequests(auth -> auth
        // ALB のヘルスチェック用
        .requestMatchers("/actuator/health", "/actuator/health/**").【3】()
        .anyRequest().【4】())
    .oauth2ResourceServer(oauth2 -> oauth2
        .【5】(Customizer.withDefaults())
        .authenticationEntryPoint(errorHandler)
        .accessDeniedHandler(errorHandler));
```
**問い**: CSRF 対策を無効にしても安全なのはなぜか。

<details><summary>解答（backend/src/main/java/com/saunabiyori/auth/SecurityConfig.java）</summary>

- 【1】`disable`
- 【2】`STATELESS`
- 【3】`permitAll`
- 【4】`authenticated`
- 【5】`jwt`

問い: CSRF は「ブラウザが Cookie を自動で送る」ことを悪用する攻撃。このアプリは Cookie・セッションを使わず、画面のコード（`apiFetch`）が `Authorization` ヘッダーに明示的にトークンを付ける。他のサイトから送らせたリクエストには、このヘッダーが付かない。
</details>

## F4. JwtDecoder（1章）
```java
@Bean
JwtDecoder jwtDecoder(
        @Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri}") String issuerUri,
        @Value("${app.cognito.client-id}") String clientId) {
    NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(issuerUri + "【1】").build();
    decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
            JwtValidators.createDefaultWithIssuer(【2】),
            new CognitoAccessTokenValidator(【3】)));
    return decoder;
}
```
**問い**: issuer-uri から自動で設定させず、JWKS の URL から作っているのはなぜか（decisions #40）。

<details><summary>解答（SecurityConfig.java）</summary>

- 【1】`/.well-known/jwks.json`
- 【2】`issuerUri`
- 【3】`clientId`

問い: 自動設定は、起動時に issuer（Cognito）へ通信して設定を取りに行く。`.env` がない状態や、ネットワークのないテストで起動できなくなる。JWKS の URL から作れば、公開鍵は最初の検証のときに取りに行く。
`createDefaultWithIssuer` は署名・期限（exp・nbf）・発行者（iss）を確認し、Cognito 固有の確認を `CognitoAccessTokenValidator` で足している。
</details>

## F5. Cognito のアクセストークンの確認（1章）
```java
@Override
public OAuth2TokenValidatorResult validate(Jwt jwt) {
    if (!"【1】".equals(jwt.getClaimAsString("【2】"))) {
        return failure("token_use が access ではありません");
    }
    // クライアント ID が未設定なら、どのトークンも受け付けない
    if (clientId == null || clientId.isBlank() || !clientId.equals(jwt.getClaimAsString("【3】"))) {
        return failure("client_id が一致しません");
    }
    return OAuth2TokenValidatorResult.success();
}
```
**問い**: 「クライアント ID が未設定ならすべて拒否」にしているのはなぜか（未設定なら確認を飛ばす、にしない理由）。

<details><summary>解答（auth/CognitoAccessTokenValidator.java）</summary>

- 【1】`access`
- 【2】`token_use`
- 【3】`client_id`

問い: 設定漏れのときに「確認しない＝同じユーザープールの別のアプリのトークンも通る」と、気づかないまま穴が開く。安全側に倒し、設定漏れはすぐに分かる失敗（全部 401）にする。
</details>

## F6. ログイン中のユーザーを特定する（1章・2章）
```java
/** /api/profile 以外の API 用。users に行がなければ 403（先に POST /api/profile が必要）。 */
public User require(Jwt jwt) {
    return find(jwt).orElseThrow(() -> new 【1】("プロフィールが作成されていません"));
}

public Optional<User> find(Jwt jwt) {
    return userRepository.【2】(subOf(jwt));
}
```
```java
// SaunaRecordService
private SaunaRecord findOwn(Long id, User user) {
    return recordRepository.【3】(id, user.getId())
            .orElseThrow(() -> new 【4】("記録が見つかりません"));
}
```

<details><summary>解答（auth/CurrentUserResolver.java、record/SaunaRecordService.java）</summary>

- 【1】`ForbiddenException`（403）
- 【2】`findByCognitoSub`
- 【3】`findByIdAndUserId`
- 【4】`NotFoundException`（404。他人の記録も「ない」のと同じ扱い）

Controller は `@AuthenticationPrincipal Jwt jwt` を受け取って Service に渡すだけ。ユーザー ID を URL やボディから受け取る場所はどこにもない。
</details>

## F7. 並び順（2章）
```java
public enum RecordSort {
    NEW("new", Sort.by(Sort.Order.desc("visitDay"), Sort.Order.【1】("id"))),
    OLD("old", Sort.by(Sort.Order.asc("visitDay"), Sort.Order.asc("id"))),
    RATING("rating", Sort.by(Sort.Order.desc("【2】"), Sort.Order.desc("id"))),
    FAVORITE("favorite", Sort.by(Sort.Order.desc("favorite"), Sort.Order.desc("visitDay"), Sort.Order.desc("id")));

    /** クエリの値（new / old / rating / favorite）から。それ以外は 400。 */
    public static RecordSort from(String value) { ... }
}
```
**問い1**: どの並びも最後に `id` で並べているのはなぜか。
**問い2**: クエリの `sort` を、そのまま `Sort.by(sort)` に渡さないのはなぜか。

<details><summary>解答（record/RecordSort.java）</summary>

- 【1】`desc`
- 【2】`overallScore`（DB の列名 `overall_score` ではなく、エンティティのフィールド名）

問い1: 訪問日や評価が同じ記録が複数あると、DB は並び順を保証しない。ページ送りのたびに順番が入れ替わり、同じ記録が2ページに出たり、どのページにも出なかったりする。一意な id で最後に並べて順番を確定させる。
問い2: 決めた値（new/old/rating/favorite）以外を受け付けないため。任意のフィールド名で並べ替えられると、意図しない列（内部の列）で並べたり、エラーで中の情報を漏らしたりする。
</details>

## F8. 記録の削除と S3（3章）
```java
@Transactional
public void delete(Jwt jwt, Long id) {
    User user = currentUserResolver.require(jwt);
    SaunaRecord record = findOwn(id, user);
    List<String> photoKeys = photoService.【1】(record.getId());   // ①
    recordRepository.delete(record);                                 // ②
    storageService.【2】(photoKeys, "記録 id=" + record.getId() + " の削除");  // ③
}
```
**問い**: ①と②の順番を入れ替えるとどうなるか。

<details><summary>解答（record/SaunaRecordService.java）</summary>

- 【1】`s3KeysOf`
- 【2】`deleteAfterCommit`

問い: 写真の行は `ON DELETE CASCADE` で記録と一緒に消えるので、②の後ではキーを取れない。S3 のファイルが孤立ファイルとして残ってしまう。
</details>

## F9. コミットの後で S3 から消す（3章）
```java
public void deleteAfterCommit(Collection<String> keys, String context) {
    if (keys.isEmpty()) {
        return;
    }
    List<String> targets = List.copyOf(keys);
    if (!TransactionSynchronizationManager.【1】()) {
        deleteQuietly(targets, context);    // トランザクションの外ならその場で消す
        return;
    }
    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
        @Override
        public void 【2】() {
            deleteQuietly(targets, context);
        }
    });
}
```
**問い**: `deleteQuietly` は削除に失敗しても例外を投げず、`log.error(...)` を出すだけ。例外を投げない理由と、【5章へ】本番でそのログをどこで探すかを答える。

<details><summary>解答（storage/StorageService.java）</summary>

- 【1】`isSynchronizationActive`
- 【2】`afterCommit`

問い: コミットの後なので、DB の変更はもう確定している。ここで例外にして 500 を返すと、利用者には「失敗した」と見えるのに記録は消えている、というずれが起きる。S3 の削除はめったに失敗しないので、ERROR ログに context と残ったキーを出して、後で手で消す（decisions #60。定期的な掃除は roadmap 6章）。本番では CloudWatch Logs で「S3 のオブジェクトを削除できませんでした」を検索する。
</details>

## F10. アップロード完了の確認（3章）
```java
@Transactional
public void complete(Jwt jwt, Long id) {
    User user = currentUserResolver.require(jwt);
    SaunaPhoto photo = photoRepository.findByIdAndUserId(id, user.getId())
            .orElseThrow(() -> new NotFoundException("写真が見つかりません"));
    if (photo.getStatus() == PhotoStatus.【1】) {
        return;                                   // 何度呼んでも同じ結果
    }
    ObjectInfo object = storageService.【2】(photo.getS3Key())
            .orElseThrow(() -> new BadRequestException("file", "ファイルがアップロードされていません"));
    if (object.size() > MAX_FILE_SIZE) {
        storageService.【3】(photo.getS3Key());
        throw new BadRequestException("file", "10MB以下のファイルを選んでください");
    }
    if (!photo.getContentType().equals(object.contentType())) {
        storageService.【3】(photo.getS3Key());
        throw new BadRequestException("file", "ファイルの形式が正しくありません");
    }
    photo.markUploaded(Math.toIntExact(object.【4】()));
}
```
**問い**: サイズ超過のとき、ここでは `deleteAfterCommit` ではなく、その場で消す `delete` を使っている。なぜそれでよいか。

<details><summary>解答（photo/PhotoService.java）</summary>

- 【1】`UPLOADED`
- 【2】`head`
- 【3】`delete`
- 【4】`size`

問い: このファイルは DB のどこからも使われていない（行は PENDING のまま残り、後で定期削除される）。DB のロールバックで「使うはずのファイル」が消える心配がないので、すぐに消してよい。逆に、記録やプロフィールが**使っていた**ファイルを消すときは、DB の変更が確定するまで待つ（`deleteAfterCommit`）。
</details>

## F11. 使われなかった写真の定期削除（3章・【5章へ】）
```sql
DELETE FROM sauna_photos
WHERE created_at < :threshold
  AND (status = '【1】' OR sauna_record_id IS 【2】)
【3】 s3_key
```
**問い**: この削除を「SELECT で対象を取る → 1件ずつ DELETE」の2段階で書くと、本番（Spring のタスクが2つ）で何が起きうるか。

<details><summary>解答（photo/PhotoCleanupService.java）</summary>

- 【1】`PENDING`
- 【2】`NULL`
- 【3】`RETURNING`

問い: 2つのタスクが同時に SELECT して、同じ写真を両方が処理する（S3 の削除が2回・ログが2回）。また SELECT から DELETE までの間に、その写真が記録に紐づけられると、使っている写真を消してしまう。1つの DELETE 文にすれば、PostgreSQL が行のロックと WHERE の再評価で防いでくれる。
</details>

## F12. クライアントから受け取ったキーの確認（4章）
```java
// 「../」などで他のプレフィックスを指せないよう、プレフィックスの後ろは UUID.拡張子 の形だけ認める
if (!key.startsWith(prefixOf(user)) || expectedType == null
        || !key.substring(prefixOf(user).length()).matches("【1】")) {
    throw new BadRequestException("key", "選べない画像です");
}
```
`prefixOf(user)` は `"users/" + user.getId() + "/profile/"`。

**問い**: `startsWith` だけでは足りないのはなぜか。具体的なキーの例を挙げて答える。

<details><summary>解答（profile/ProfileImageService.java）</summary>

- 【1】`[0-9a-f-]{36}\\.(jpg|png)`（Java の文字列の中なので `\\.`）

問い: 例えば `users/1/profile/../../2/photos/xxx.jpg` は `users/1/profile/` で始まるが、`..` で他人（id=2）の写真を指している。S3 のキーとしては `..` は普通の文字だが、扱いを間違えると他人のファイルを自分のプロフィール画像に設定できてしまう。プレフィックスの後ろを「UUID.拡張子」の形に限ることで、サーバーが発行した形のキーだけを受け付ける（decisions #62）。
</details>

## F13. API を呼ぶ共通の関数（1章）
```ts
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const { tokens } = await 【1】()
  if (tokens?.accessToken) {
    headers.set('Authorization', `【2】 ${tokens.accessToken.toString()}`)
  }
  const res = await fetch(path, { ...init, headers })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string; errors?: Record<string, string> }
    throw new ApiError(res.status, body.message ?? res.statusText, body.errors ?? {})
  }
  if (res.status === 【3】) {
    return undefined as T
  }
  return (await res.json()) as T
}
```
**問い**: 【1】の関数は、アクセストークンの期限（30分）が切れていたらどうするか。

<details><summary>解答（frontend/src/api/client.ts）</summary>

- 【1】`fetchAuthSession`（`aws-amplify/auth`）
- 【2】`Bearer`
- 【3】`204`（ボディがないので `res.json()` するとエラーになる）

問い: リフレッシュトークン（30日）で新しいアクセストークンを取ってから返す。そのため画面は、期限切れを気にせずに毎回これを呼べばよい。
</details>

## F14. S3 への PUT（3章）
```ts
export async function putToS3(uploadUrl: string, file: File): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: '【1】',
    headers: { 'Content-Type': 【2】 },
    body: file,
  })
  if (!res.ok) throw new Error(`S3 へのアップロードに失敗しました（${res.status}）`)
}
```
**問い**: ここで `apiFetch` を使わないのはなぜか。

<details><summary>解答（frontend/src/api/photos.ts）</summary>

- 【1】`PUT`
- 【2】`file.type`（upload-url を発行したときと同じ Content-Type。署名に含まれている）

問い: `apiFetch` は `Authorization: Bearer ...` を付ける。署名付きURLは URL 自体に署名が入っているので、別の認証ヘッダーは要らず、本物の S3 では両方あるとエラーになる（ハンズオン5の問い6）。また Content-Type を `application/json` にされても困る。
</details>

## F15. 初回ログインでプロフィールを作る（1章）
```ts
export async function ensureProfile(): Promise<Profile> {
  try {
    return await getProfile()
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 【1】) throw error
  }
  const attributes = await 【2】()
  return createProfile(attributes.【3】 ?? '')
}
```

<details><summary>解答（frontend/src/auth/ensureProfile.ts）</summary>

- 【1】`404`
- 【2】`fetchUserAttributes`
- 【3】`preferred_username`（新規登録のときに Cognito に保存したユーザー名）

404 以外のエラー（500、ネットワークのエラーなど）はそのまま投げる。そうしないと、一時的なエラーのたびにプロフィールを作り直そうとして 409 になる。
</details>

## F16. テーブルの定義（2章・3章）
```sql
CREATE TABLE users (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cognito_sub       UUID         NOT NULL 【1】,
    username          VARCHAR(50)  NOT NULL,
    profile_image_key VARCHAR(255) UNIQUE,
    ...
);

CREATE TABLE sauna_records (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT       NOT NULL REFERENCES users (id) ON DELETE 【2】,
    overall_score   NUMERIC(2,1) NOT NULL 【3】 (overall_score BETWEEN 1.0 AND 5.0),
    ...
);

-- user_id の外部キーのインデックスを兼ねる（先頭列が user_id）
CREATE INDEX idx_sauna_records_user_id_visit_day ON sauna_records (【4】, 【5】);
```
**問い**: アプリ側（`@DecimalMin`・`@DecimalMax`）でも評価の範囲を確認しているのに、DB にも CHECK を付けるのはなぜか。

<details><summary>解答（backend/src/main/resources/db/migration/V1__init.sql）</summary>

- 【1】`UNIQUE`
- 【2】`CASCADE`
- 【3】`CHECK`
- 【4】`user_id`
- 【5】`visit_day`

問い: DB は最後の砦。アプリのバグや、手で SQL を実行したとき（ハンズオンのように）でも、おかしな値を入れさせない。アプリの確認は利用者に分かりやすいエラーを返すため、DB の確認はデータを守るため、と役割が違う。
インデックスの列の順番も大事で、`WHERE user_id = ? ORDER BY visit_day` の一覧に効き、先頭が user_id なので外部キーのインデックスも兼ねる。
</details>

---

## ここから 5章の予習（まだリポジトリにないコード）

## F17. nginx のキャッシュ設定（5章の最初のブランチ）
ハンズオン6で見つけた2つの問題（キャッシュの設定がない、存在しない `/assets/` が 200 の HTML になる）を直す。
```nginx
server {
    listen 80;
    root /usr/share/nginx/html;

    location = /healthz {
        access_log off;
        return 200 'ok';
    }

    # ハッシュ付きのファイル名。中身が変わればファイル名も変わる
    location /assets/ {
        try_files $uri 【1】;
        add_header Cache-Control "public, max-age=【2】, 【3】";
    }

    # 毎回サーバーに確認させ、デプロイ後すぐに新しい JS のファイル名を知らせる
    location = /index.html {
        add_header Cache-Control "【4】";
    }

    location / {
        try_files $uri /index.html;
    }
}
```
**問い**: `/records` を開いたとき、`location /` の `try_files` で `/index.html` に移る。このとき【4】の `Cache-Control` は付くか。

<details><summary>解答</summary>

- 【1】`=404`
- 【2】`31536000`（1年。秒）
- 【3】`immutable`（期限内は再確認もしない）
- 【4】`no-cache`（キャッシュしてよいが、使う前に毎回サーバーに確認する。`no-store` は「保存しない」で別物）

問い: 付く。`try_files` の最後の引数（`/index.html`）は内部リダイレクトになり、もう一度 location を選び直すので、`location = /index.html` が使われる。5章では prod-like で `curl -I http://localhost:8081/records` を実行して、実際に確かめる。
</details>

## F18. CDK のネットワークとデータ（5章・infra）
architecture.md と infra/CLAUDE.md の決まりを、CDK のコードにすると次のようになる（実際のコードは5章で書く）。
```ts
const vpc = new ec2.Vpc(this, 'Vpc', {
  ipAddresses: ec2.IpAddresses.cidr('10.0.0.0/16'),
  maxAzs: 2,
  natGateways: 【1】,               // decisions #16
  subnetConfiguration: [
    { name: 'Public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
    { name: 'App', subnetType: ec2.SubnetType.【2】, cidrMask: 24 },   // NAT 経由で外に出られる
    { name: 'Db', subnetType: ec2.SubnetType.【3】, cidrMask: 24 },    // 外向きの通信なし
  ],
});
// ECR のイメージレイヤーと写真の操作を NAT に通さない（decisions #17）
vpc.addGatewayEndpoint('S3Endpoint', { service: ec2.GatewayVpcEndpointAwsService.【4】 });

// セキュリティグループ: 送信元は CIDR ではなく SG で指定する
springSg.addIngressRule(【5】, ec2.Port.tcp(【6】), 'from ALB');
dbSg.addIngressRule(springSg, ec2.Port.tcp(【7】), 'from Spring');

const photoBucket = new s3.Bucket(this, 'PhotoBucket', {
  blockPublicAccess: s3.BlockPublicAccess.【8】,
  enforceSSL: true,
  removalPolicy: RemovalPolicy.【9】,
  cors: [{
    allowedOrigins: ['https://sauna.example.com'],
    allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.【10】],
    allowedHeaders: ['*'],
  }],
});
```
**問い**: コンストラクト ID（`'Vpc'`、`'PhotoBucket'` など）を、デプロイした後に名前を整えたくなって変えると何が起きるか。

<details><summary>解答</summary>

- 【1】`1`
- 【2】`PRIVATE_WITH_EGRESS`
- 【3】`PRIVATE_ISOLATED`
- 【4】`S3`
- 【5】`albSg`
- 【6】`8080`
- 【7】`5432`
- 【8】`BLOCK_ALL`
- 【9】`RETAIN`（作り直すと写真が消える。RDS と Cognito のユーザープールも同じ）
- 【10】`PUT`

問い: CloudFormation の論理 ID が変わり、「古いリソースを消して、新しいリソースを作る」扱いになる（置き換え）。バケットや RDS なら、データが消えるか、RETAIN なら古いものが残ったまま空の新しいものができる。デプロイの前に必ず `cdk diff` で「replace」「destroy」がないか見る。
補足: CDK はサブネットの CIDR を自動で割り当てるので、architecture.md の表（10.0.10.0/24 など）と同じにするには、作る前に確認が要る。VPC の CIDR とサブネットの構成も、作った後に変えにくい設定。
</details>

## F19. ECS のタスク定義とサービス（5章・infra）
```ts
const container = springTaskDef.addContainer('spring', {
  image: ecs.ContainerImage.fromEcrRepository(springRepo, imageTag),
  environment: {
    USER_POOL_ID: userPoolId,          // 公開されても問題ない値
    S3_BUCKET: photoBucket.bucketName,
  },
  【1】: {                              // 平文で書かない
    DB_USERNAME: ecs.Secret.fromSecretsManager(dbSecret, 'username'),
    DB_PASSWORD: ecs.Secret.fromSecretsManager(dbSecret, 'password'),
  },
  logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'spring' }),   // 標準出力 → CloudWatch Logs
  portMappings: [{ containerPort: 8080 }],
});
// タスクロール（アプリが使う権限）: 写真バケットの users/* だけ
photoBucket.grantReadWrite(springTaskDef.【2】, 'users/*');

new ecs.FargateService(this, 'SpringService', {
  cluster,
  taskDefinition: springTaskDef,
  desiredCount: 【3】,                       // 1a・1c に1つずつ
  assignPublicIp: 【4】,
  vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS },
  securityGroups: [springSg],
  circuitBreaker: { rollback: 【5】 },       // デプロイが失敗したら前のタスク定義に戻す
  enableExecuteCommand: 【6】,               // ECS Exec
});
```
**問い1**: 「タスクロール」と「タスク実行ロール」の違いは何か。ECR からイメージを pull する権限・Secrets Manager の値を取る権限・S3 に写真を置く権限は、それぞれどちらに付くか。
**問い2**: `ecs.Secret.fromSecretsManager` で渡した値も、コンテナの中では環境変数になる。では `environment` に平文で書くのと何が違うか。

<details><summary>解答</summary>

- 【1】`secrets`
- 【2】`taskRole`
- 【3】`2`
- 【4】`false`
- 【5】`true`
- 【6】`true`

問い1: タスク実行ロールは ECS（エージェント）がタスクを**起動するため**に使う。ECR からの pull、CloudWatch Logs への出力、Secrets Manager の値の取得はこちら。タスクロールは**アプリ（Spring）が**実行中に使う。S3 の写真の Get・Put・Delete と、ECS Exec 用の ssmmessages はこちら（infra/CLAUDE.md の「最小権限」）。
問い2: タスク定義（コンソール・API・CloudFormation のテンプレート）に値が残らず、IAM で読める人を絞れる。ローテーションで値が変わっても、タスク定義を変えなくてよい（ただし起動時に1回渡されるだけなので、ローテーションの後は Spring が取り直す仕組みが要る。backend/CLAUDE.md）。
</details>

## F20. GitHub Actions から AWS にデプロイする（5章・CI）
```yaml
on:
  workflow_dispatch:
    inputs:
      image-tag:
        description: デプロイするイメージのタグ（コミットの SHA）
        required: true

permissions:
  【1】: write          # OIDC のトークンをもらうため
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-24.04
    environment: 【2】   # GitHub Environments の承認を挟む
    steps:
      - uses: aws-actions/configure-aws-credentials@v5   # バージョンは導入時に確認する
        with:
          role-to-assume: ${{ vars.AWS_DEPLOY_ROLE_ARN }}
          aws-region: 【3】
      # 以降、指定されたタグのイメージでタスク定義を更新し、ECS のサービスを更新する
```
IAM ロールの信頼ポリシーの条件（このロールを引き受けられるのは、このリポジトリの prod の Environment で動くワークフローだけ）:
```json
"Condition": {
  "StringEquals": {
    "token.actions.githubusercontent.com:aud": "【4】",
    "token.actions.githubusercontent.com:sub": "repo:hiro-53-RareTECH/saunaBiyori:【5】:prod"
  }
}
```
**問い**: 本番を「1つ前のバージョンに戻す」には、このワークフローをどう使うか。

<details><summary>解答</summary>

- 【1】`id-token`
- 【2】`prod`
- 【3】`ap-northeast-1`
- 【4】`sts.amazonaws.com`
- 【5】`environment`（main ブランチで絞るなら `repo:<owner>/<repo>:ref:refs/heads/main`）

問い: 1つ前のイメージのタグ（コミットの SHA）を入力して、もう一度実行する（decisions #33）。イメージを SHA で区別して ECR に残しているから戻せる。`latest` のような同じタグを上書きする運用では戻せない（CLAUDE.md でも `latest` を使わない決まり）。
</details>
