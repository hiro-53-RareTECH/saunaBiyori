# サウナ日和

サウナに行った記録（施設名・訪問日・写真・評価・感想）を残す Web アプリです。
スマホで使うことを想定した SPA で、AWS 上に公開しています。

- 公開 URL: https://sauna-biyori.com
- 構成: React + Vite（SPA）／ Spring Boot（REST API）／ PostgreSQL ／ Amazon Cognito（認証）／ Amazon S3（写真）
- インフラ: AWS（ECS on Fargate、ALB、RDS、CDK で管理）

> レビューの方へ：まず「[5分でわかる設計の要点](#5分でわかる設計の要点)」を読み、
> 動かして確認する場合は「[ローカルで動かす](#ローカルで動かす)」へ進んでください。

---

## 目次

1. [できること](#できること)
2. [5分でわかる設計の要点](#5分でわかる設計の要点)
3. [システム構成](#システム構成)
4. [認証の流れ](#認証の流れ)
5. [写真のアップロードの流れ](#写真のアップロードの流れ)
6. [データベース](#データベース)
7. [API](#api)
8. [AWS 構成](#aws-構成)
9. [CI/CD とデプロイ](#cicd-とデプロイ)
10. [セキュリティで気をつけたこと](#セキュリティで気をつけたこと)
11. [ローカルで動かす](#ローカルで動かす)
12. [レビューで見てほしいところ](#レビューで見てほしいところ)
13. [既知の制約・今後の課題](#既知の制約今後の課題)
14. [ドキュメントの一覧](#ドキュメントの一覧)

---

## できること

| 分類 | 機能 |
|---|---|
| アカウント | 新規登録（メールの確認コード）、ログイン・ログアウト、パスワード再設定、メールアドレス・パスワードの変更 |
| サウナ記録 | 作成・閲覧・編集・削除、写真（1件に最大5枚、先頭がサムネイル）、4項目の評価（サウナ室・水風呂・休憩スペース・総合、1.0〜5.0） |
| 一覧 | 並び替え（新しい順・古い順・評価順・お気に入り順）、ページ送り（1ページ6件） |
| お気に入り | 記録ごとに登録・解除 |
| マイページ | ユーザー名・プロフィール画像の変更、総記録数の表示 |

画面の一覧と遷移は [docs/screens.md](docs/screens.md) にあります。

---

## 5分でわかる設計の要点

| 論点 | 選んだ方法 | 理由 |
|---|---|---|
| 画面の作り方 | SPA（CSR）。画面の URL（`/records/12`）と API の URL（`/api/sauna-records/12`）を分ける | 画面は nginx が静的ファイルを返すだけにし、API（JSON）は Spring に集中させる。ALB のパスで振り分けるので同じドメインになり、CORS が不要 |
| API の形 | REST + JSON。対象の ID は URL に、内容は JSON に入れる | 「どのリソースに」「何をするか」を URL とメソッドで表す。お気に入りは `PUT`／`DELETE` にして、何度呼んでも同じ結果になるようにした |
| 認証 | Amazon Cognito。独自の画面から Amplify（`aws-amplify/auth`）で呼ぶ | パスワードの保存・メール確認・再設定を自前で作らない。DB にはメールアドレスもパスワードも持たない |
| ログイン状態 | セッションではなく JWT（Cognito のアクセストークン） | SPA と API が分かれていて、サーバーに状態を持たなくてよい。Spring のタスクを2つにしても、セッションの共有が不要 |
| ユーザーの特定 | トークンの `sub` で `users.cognito_sub` を検索 | `sub` は Cognito のユーザーごとに変わらない ID。メールアドレスは変更できるのでキーにしない |
| 写真 | S3 の署名付き URL で、ブラウザと S3 が直接やり取りする | 大きなファイルを Spring に通さない。バケットは非公開のまま、本人の写真だけを短時間見せられる |
| 実行環境 | ECS on Fargate（nginx と Spring の2サービス、各2タスク） | 開発環境の Docker をそのまま使え、サーバーの管理が不要 |
| 可用性 | 2つの AZ に ECS タスクを配置、RDS は Multi-AZ | 片方の AZ が止まってもサービスを続けられる（学習のため、短期公開でもこの構成にした） |
| IaC | AWS CDK（TypeScript）。スタックを役割ごとに分割 | ホストゾーンと予算アラート（AWS Budgets）を除くリソースをコードで管理し、差分を確認してから反映する |
| デプロイ | main へのマージでイメージを作り、本番へのデプロイは手動（承認あり） | イメージの作成と本番への反映を分け、反映のタイミングを自分で決める。前の SHA を指定すれば戻せる |

設計の判断の経緯は [docs/decisions.md](docs/decisions.md) に番号つきで残しています。

---

## システム構成

```mermaid
flowchart LR
  user[ブラウザ／スマホ]
  subgraph AWS["AWS（東京リージョン）"]
    r53[Route 53<br/>sauna-biyori.com]
    waf[WAF]
    alb[ALB<br/>HTTPS 終端]
    nginx[ECS: nginx ×2<br/>画面（HTML・JS・CSS）]
    spring[ECS: Spring ×2<br/>API（JSON）]
    rds[(RDS PostgreSQL<br/>Multi-AZ)]
    s3[(S3<br/>写真・非公開)]
    cognito[Cognito<br/>ユーザープール]
    sm[Secrets Manager<br/>DB の認証情報]
  end
  user -->|①画面| r53 --> alb
  waf -.- alb
  alb -->|/*| nginx
  alb -->|/api/* JWT 検証| spring
  spring --> rds
  spring --> sm
  user -->|②ログイン・新規登録| cognito
  user -->|③写真を直接 PUT／GET<br/>署名付き URL| s3
  spring -->|存在確認・削除| s3
```

| 番号 | 通信 | 内容 |
|---|---|---|
| ① | ブラウザ → ALB | `/*` は nginx が画面を返す。`/api/*` は ALB が JWT を検証してから Spring へ転送 |
| ② | ブラウザ → Cognito | 新規登録・ログイン・トークンの発行。Spring は関わらない |
| ③ | ブラウザ → S3 | Spring が発行した署名付き URL で、写真を直接アップロード・表示 |

詳細（サブネット、セキュリティグループ、ルーティング）は [docs/architecture.md](docs/architecture.md)、構成図は [docs/aws/aws-architecture.drawio](docs/aws/aws-architecture.drawio) にあります。

---

## 認証の流れ

```mermaid
sequenceDiagram
  participant B as ブラウザ（React）
  participant C as Cognito
  participant A as ALB
  participant S as Spring
  participant D as DB
  B->>C: signIn（メール・パスワード、SRP）
  C-->>B: ID トークン・アクセストークン・リフレッシュトークン
  B->>A: GET /api/profile<br/>Authorization: Bearer アクセストークン
  A->>A: 署名・有効期限・iss・token_use=access・client_id を検証
  A->>S: 転送（トークンはそのまま）
  S->>S: 同じ検証（多層防御。ローカルには ALB がないため）
  S->>D: cognito_sub = トークンの sub で users を検索
  alt 初回ログイン（users にない）
    S-->>B: 404
    B->>A: POST /api/profile（username）
    S->>D: users を作成
    S-->>B: 201 プロフィール
  else 2回目以降
    S-->>B: 200 プロフィール
  end
```

- 新規登録は `signUp` → メールの確認コードで `confirmSignUp` → `autoSignIn` でそのままログインします。
- ログアウトは `signOut` で、ブラウザのトークンを消します。
- Cognito の ID（ユーザープール ID・クライアント ID）はブラウザの JS に含まれる公開される値ですが、リポジトリには書かず、ビルド時に GitHub の Variables から渡しています。

---

## 写真のアップロードの流れ

```mermaid
sequenceDiagram
  participant B as ブラウザ
  participant S as Spring
  participant D as DB
  participant S3 as S3
  B->>S: POST /api/photos/upload-url（種類・サイズ）
  S->>D: sauna_photos に PENDING で仮登録
  S-->>B: photoId と署名付き URL（PUT、5分有効）
  B->>S3: PUT（写真のファイル）
  B->>S: POST /api/photos/{id}/complete
  S->>S3: HeadObject（存在とサイズを確認）
  S->>D: UPLOADED に更新
  B->>S: POST /api/sauna-records（photoIds を含む）
  S->>D: 記録を作成し、写真を記録に紐づける
```

- 表示するときは、Spring が所有者を確認してから、署名付き URL（GET、1時間有効）を発行します。
- 記録に使われなかった写真（PENDING のまま、またはどの記録にも紐づかないまま、作成から24時間たったもの）は、1日1回の定期処理で DB と S3 から削除します。ECS の2つのタスクで同時に動いても問題がないように作っています。

---

## データベース

```mermaid
erDiagram
  users ||--o{ sauna_records : "記録する"
  users ||--o{ sauna_photos : "アップロードする"
  sauna_records |o--o{ sauna_photos : "写真（最大5枚）"
  users {
    BIGINT id PK
    UUID cognito_sub UK
    VARCHAR username
    VARCHAR profile_image_key
  }
  sauna_records {
    BIGINT id PK
    BIGINT user_id FK
    VARCHAR sauna_name
    DATE visit_day
    NUMERIC sauna_room
    NUMERIC cold_bath
    NUMERIC relaxation_area
    NUMERIC overall_score
    BOOLEAN favorite
    VARCHAR feedback
  }
  sauna_photos {
    BIGINT id PK
    BIGINT user_id FK
    BIGINT sauna_record_id FK "投稿前は NULL"
    VARCHAR s3_key UK
    VARCHAR status "PENDING／UPLOADED"
    SMALLINT sort_order "0 がサムネイル"
  }
```

- メールアドレスとパスワードは Cognito が管理し、DB には持ちません。
- 評価は `NUMERIC(2,1)` で、DB の CHECK 制約でも 1.0〜5.0 に制限しています。
- スキーマの変更は Flyway のマイグレーションで行い、Spring の起動時に適用します。

列の型・制約・インデックスは [docs/er.md](docs/er.md) にあります。

---

## API

すべて `/api/*` で、`Authorization: Bearer <アクセストークン>` が必要です（ないか無効なら 401）。

| 分類 | 主なエンドポイント |
|---|---|
| プロフィール | `GET`・`POST`・`PUT /api/profile`、`POST /api/profile/image/upload-url`、`PUT`・`DELETE /api/profile/image` |
| サウナ記録 | `GET /api/sauna-records?sort=new&page=1`、`GET`・`PUT`・`DELETE /api/sauna-records/{id}`、`POST /api/sauna-records` |
| お気に入り | `PUT`・`DELETE /api/sauna-records/{id}/favorite` |
| 写真 | `POST /api/photos/upload-url`、`POST /api/photos/{id}/complete` |

- 他人の記録や、存在しない記録は、どちらも 404 を返します（他人の記録があるかどうかを推測させないため）。
- エラーは `{ "message": "...", "errors": { "項目名": "メッセージ" } }` の形で返します。

リクエスト・レスポンス・入力ルールの詳細は [docs/api.md](docs/api.md) にあります。

---

## AWS 構成

| 区分 | リソース | ポイント |
|---|---|---|
| ネットワーク | VPC（2 AZ）、パブリック・App・DB の3種類のサブネット | ECS タスクと RDS はプライベートサブネットに置き、インターネットから直接届かない |
| 外向き通信 | NAT Gateway（1台）、S3 のゲートウェイ型 VPC エンドポイント | NAT は費用を抑えるため1台（学習用として許容）。ECR のイメージ本体の取得と、Spring からの写真の操作（存在確認・削除）は無料の S3 エンドポイントを通す |
| 入口 | Route 53（A レコード、Alias）、ACM、WAF、ALB | HTTP は HTTPS へリダイレクト。WAF は AWS のマネージドルールと、IP ごとのリクエスト数の制限 |
| アプリ | ECS on Fargate（nginx・Spring、各2タスク） | サーキットブレーカー（失敗したら自動で元に戻す）、ECS Exec、ログは CloudWatch Logs に1か月 |
| データ | RDS PostgreSQL（Multi-AZ）、S3（非公開） | DB のパスワードは RDS が Secrets Manager で管理し、自動でローテーションする |
| 認証 | Cognito ユーザープール | ALB と Spring の両方で JWT を検証 |

### CDK のスタック

| スタック | 内容 |
|---|---|
| `SaunaBiyori-dev-Network` | VPC、サブネット、NAT Gateway、VPC エンドポイント、Spring のセキュリティグループ（ほかのセキュリティグループは、使うスタックで作る） |
| `SaunaBiyori-dev-Data` | RDS、写真の S3 バケット |
| `SaunaBiyori-dev-Auth` | Cognito ユーザープール（ID は SSM パラメータストアに書き、App が読む） |
| `SaunaBiyori-dev-Ecr` | ECR（frontend・backend）、GitHub Actions 用の OIDC プロバイダーとロール |
| `SaunaBiyori-dev-App` | ECS、ALB、ACM、WAF、Route 53 のレコード |

Route 53 のホストゾーンは手動で作成し、CDK からは ID で参照しています（作り直すとネームサーバーが変わり、ドメイン側の設定もやり直しになるため）。

### 工夫したところ

- **DB のパスワードのローテーションに追従する**：タスク定義の `secrets` はタスクの起動時に1回だけ値を入れる仕組みなので、ローテーションでパスワードが変わると、動いているタスクが DB に接続できなくなります。そこで、Spring がシークレットの ARN を受け取り、実行中に Secrets Manager から読む方式にしました。
- **JWT を ALB で検証する**：CDK の L2 では追加のクレーム（`token_use`、`client_id`）を指定できないため、L1（`CfnListenerRule`）で書いています。このとき、ALB から Spring への通信を許可するセキュリティグループのルールを、自分で追加する必要がありました。
- **ECR の保持数**：イメージはマージのたびに増えますが、本番に反映するのは手動で選んだものだけです。古いイメージを自動で削除すると、本番で動いているイメージまで消える可能性があるため、保持数に余裕（30個）を持たせています。

---

## CI/CD とデプロイ

```mermaid
flowchart LR
  pr[Pull Request] -->|CI| ci[lint・型チェック・テスト<br/>Docker イメージのビルド<br/>cdk synth]
  ci -->|ci-ok が成功| merge[Squash and merge]
  merge -->|Push images| ecr[(ECR<br/>タグ = コミットの SHA)]
  ecr -->|手動実行 + 承認| deploy[cdk deploy App<br/>-c imageTag=SHA]
  deploy --> ecs[ECS のローリング更新]
```

| 段階 | 内容 |
|---|---|
| ブランチ | GitHub Flow（`main` と作業用ブランチだけ）。main は保護し、PR と CI の成功（`ci-ok`）が必須 |
| CI | frontend の lint・型チェック・テスト、backend のテスト、本番用イメージのビルド、infra の型チェック・テスト・`cdk synth`、秘密情報のスキャン（gitleaks） |
| イメージの作成 | main へのマージで、frontend・backend のイメージを ECR に push（タグはコミットの SHA） |
| デプロイ | GitHub Actions の手動実行（SHA を入力）→ Environments の `dev` で承認 → AppStack を `cdk deploy -c imageTag=<SHA>` で更新 |
| 元に戻す | 前の SHA を指定して、同じワークフローを実行する |

- GitHub Actions から AWS へは **OIDC** で認証し、アクセスキーをどこにも保存していません。
- ロールは用途ごとに2つに分けています。
  - イメージの push 用：main ブランチからの実行だけが使え、ECR への push だけができる
  - デプロイ用：Environments の `dev`（承認つき）からの実行だけが使え、CDK の bootstrap のロールを引き受けることだけができる
- デプロイも `cdk deploy` で行うので、CDK とワークフローでイメージの管理が二重になりません（ワークフローがタスク定義を直接書き換えて、次の `cdk deploy` で古いイメージに戻る、という事故が起きません）。

ブランチの運用は [docs/git-strategy.md](docs/git-strategy.md)、デプロイ・元に戻す手順・運用は [docs/operations.md](docs/operations.md) にあります。

---

## セキュリティで気をつけたこと

| 対象 | 対策 |
|---|---|
| 認証情報 | AWS のアクセスキー、DB のパスワード、テスト用アカウントのパスワードをリポジトリに置かない。`.env` は Git の管理外 |
| Public リポジトリ | AWS のアカウント ID、ホストゾーン ID、ロールの ARN は GitHub の Secrets、Cognito の ID は Variables に置く。Secret scanning と Push protection を有効化 |
| 通信 | HTTPS のみ（HTTP はリダイレクト）。ECS タスクと RDS はプライベートサブネット |
| 入口 | WAF（一般的な攻撃、SQL インジェクション、既知の不正な入力、IP ごとのリクエスト数の制限） |
| API | ALB と Spring の両方で JWT を検証。他人の記録は 404 にして、存在を推測させない |
| 写真 | S3 は非公開。所有者を確認してから署名付き URL を発行。アップロード後にサイズと種類を確認 |
| IAM | 最小権限（例：Spring は写真バケットの `users/*` の下だけを読み書きでき、DB のシークレットだけを読める） |
| DB | パスワードは Secrets Manager で自動ローテーション。RDS には Spring からの接続だけを許可 |

---

## ローカルで動かす

必要なものは **Docker（Docker Desktop など）と Git だけ**です。Java や Node.js のインストールは不要です。
DB、S3 互換ストレージ（SeaweedFS）、backend、frontend をすべてコンテナで動かします。Cognito だけは AWS 上の開発用のユーザープールを使います。

1. リポジトリを取得する

   ```bash
   git clone https://github.com/hiro-53-RareTECH/saunaBiyori.git
   cd saunaBiyori
   ```

2. 設定ファイルを作る

   ```bash
   cp .env.example .env
   ```

   `.env` に、開発者から別途共有された Cognito の開発用の ID を記入します（リポジトリには書いていません）。

3. 起動する（初回はイメージの作成に数分かかります）

   ```bash
   docker compose up --build
   ```

4. ブラウザで http://localhost:5173 を開く
5. 「新規登録」からアカウントを作る（実在するメールアドレスに確認コードが届きます）

止めるときは `Ctrl + C` のあと `docker compose down`、データも消すときは `docker compose down -v` です。

| 症状 | 対処 |
|---|---|
| ポートが使われていると出る | `compose.yaml` の `ports` に書かれたポートを使っている、ほかのアプリを止める |
| 画面は出るが API がエラー | `docker compose logs backend` でエラーを確認 |
| 最初からやり直したい | `docker compose down -v` → `docker compose up --build` |

詳しくは [docs/dev-environment.md](docs/dev-environment.md) にあります。

---

## レビューで見てほしいところ

### 動作の確認（https://sauna-biyori.com またはローカル）

- [ ] 新規登録 → 確認コード → ログインまで迷わずできるか
- [ ] 写真つきの記録を作成し、一覧・詳細・編集・削除ができるか
- [ ] 一覧の並び替えとページ送りが、期待どおりの順番になっているか
- [ ] お気に入りの登録・解除、マイページの変更ができるか
- [ ] スマホで、レイアウトの崩れや操作しにくいところがないか

### 設計についての意見がほしいところ

- API の設計（URL・メソッド・ステータスコード）が自然か
- 写真のアップロード方式（仮登録 → 直接アップロード → 完了の通知）で、抜けている考慮がないか
- 認証を ALB と Spring の両方で検証している構成が妥当か
- AWS 構成の費用と可用性のバランス（NAT Gateway 1台、RDS Multi-AZ など）

---

## 既知の制約・今後の課題

- NAT Gateway は1台なので、その AZ が止まると外向きの通信（イメージの取得、ログの送信など）が止まります。本番運用なら AZ ごとに置きます。
- 環境は `dev` の1つだけです（学習用・短期公開のため）。
- 本番へのデプロイで戻せるのはイメージだけで、DB のスキーマは戻りません。マイグレーションは、1つ前のバージョンのアプリでも動く形（列の追加を先に、削除は次のリリースで）にしています。
- 費用は、常時動かすと月に約 $193 が目安です（税別、2026-12 時点の単価。ALB、NAT Gateway、RDS Multi-AZ、Fargate など）。内訳と、使わない期間の止め方は [docs/operations.md](docs/operations.md) にあります。

---

## ドキュメントの一覧

| ファイル | 内容 |
|---|---|
| [docs/screens.md](docs/screens.md) | 画面の一覧と遷移（ボタンごとの遷移先） |
| [docs/api.md](docs/api.md) | API の仕様（Cognito の呼び出しを含む） |
| [docs/er.md](docs/er.md) | テーブル定義 |
| [docs/architecture.md](docs/architecture.md) | AWS 構成の詳細 |
| [docs/decisions.md](docs/decisions.md) | 設計の判断の記録 |
| [docs/dev-environment.md](docs/dev-environment.md) | 開発環境（Docker） |
| [docs/git-strategy.md](docs/git-strategy.md) | ブランチの運用 |
| [docs/operations.md](docs/operations.md) | デプロイ、元に戻す手順、運用、費用、片付け |
| [docs/roadmap.md](docs/roadmap.md) | 開発の進め方と進み具合 |
| `CLAUDE.md` | Claude Code（AI のコーディングアシスタント）向けの指示 |
