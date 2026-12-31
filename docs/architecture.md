# AWS構成（短期公開用・学習用。CSR、可用性・耐障害性重視）

構成図は `docs/aws/aws-architecture.drawio`。

## 方針
- 開発環境のDocker資産を活かし、サーバー管理が不要な「ECS on Fargate」で動かす
- コンテナは2つ：静的ファイル（React + Vite のビルド成果物）を返す **nginx** と、API（JSON）を返す **Spring**
- レンダリングは CSR。React はブラウザで動き、`/api/*` を呼ぶ
- 東京リージョン（ap-northeast-1）、AZ は 1a と 1c の2つ。ECSタスクとRDSは両AZに配置
- ECSタスクとRDSはプライベートサブネットに置き、インターネットから直接アクセスさせない
- 機密情報はイメージやタスク定義に平文で持たせず、Secrets Manager で管理して自動ローテーションする

## 全体図
```
ブラウザ ─①②③─ Route 53（sauna-biyori.com の Alias → ALB）
   │ HTTPS 443
   ▼
 IGW → ALB（public subnet、TLS終端、ACM、WAF）
        ├ /*      → nginx タスク ×2（1a・1c、:80）         … ① 画面（HTML・JS・CSS）
        └ /api/*  → JWT検証 → Spring タスク ×2（1a・1c、:8080）… ③ API（JSON）
                                  └→ RDS PostgreSQL（マルチAZ：1aプライマリ / 1cスタンバイ）

ブラウザ ─②→ Cognito（新規登録・ログイン・トークン発行）
ブラウザ ─④⑤→ S3（サウナ画像。非公開。署名付きURLで直接 GET / PUT）

プライベートサブネット(App)からの外向き通信
  ├ NAT Gateway（1a に1台、1a・1c 両方のルートテーブルから参照）→ IGW
  │    ECR（API）、Secrets Manager、CloudWatch Logs、SSM（ECS Exec）、Cognito（JWKS）
  └ S3 ゲートウェイ型VPCエンドポイント（無料）
       ECRのイメージレイヤー、サウナ画像の操作（存在確認・削除）
```

## ネットワーク
VPC: 10.0.0.0/16

| 種別 | AZ 1a | AZ 1c | 配置するもの |
|---|---|---|---|
| パブリックサブネット | 10.0.0.0/24 | 10.0.1.0/24 | ALB のノード、NAT Gateway（1aのみ） |
| プライベートサブネット（App） | 10.0.10.0/24 | 10.0.11.0/24 | nginx・Spring のタスク |
| プライベートサブネット（DB） | 10.0.20.0/24 | 10.0.21.0/24 | RDS |

- NAT Gateway は 1a に1台だけ。1a が障害になると両AZの外向き通信が止まるが、外向き通信は主にタスク起動時（イメージ取得・Secrets取得）、ログ送信、ECS Exec に限られるため、学習用・短期公開として許容する（本番ではAZごとに配置）
- S3 はゲートウェイ型VPCエンドポイントで接続する。ECRのイメージ本体（レイヤー）はS3にあるので、イメージ取得の大きな通信をNATのデータ処理料金から外せる
- DBサブネットは外向き通信なし

## 入口（DNS・TLS・WAF・ALB）
- アプリは https://sauna-biyori.com （サブドメインなし）で公開する。環境は dev の1つだけ（docs/decisions.md #66・#67）
- DNS は Route 53 のホストゾーンで管理する。ドメインはお名前.com で取得し、ネームサーバーを Route 53 のホストゾーンのものに変更する
- ホストゾーンはネームサーバーが変わらないよう CDK では作らず、コンソールで作成したものを ID で参照する（`HostedZone.fromHostedZoneAttributes`。ID は `cdk -c` で渡し、リポジトリに書かない。decisions #68・#70）
- ドメインそのもの（Zone Apex）に付けるため、CNAME は使えない。ALB へは **Alias レコード**（A。VPC に IPv6 がないので AAAA は作らない）で向ける（CDK でホストゾーンに追加する）
- ACM の証明書（sauna-biyori.com）は同じホストゾーンで DNS 検証する。ネームサーバーの切り替えが終わるまで検証は完了しない（decisions #71）
- ALB で TLS を終端し、ACM の証明書を関連付ける。HTTP:80 は HTTPS へリダイレクト
- ALB に AWS WAF（マネージドルール：Common、SQLi、Known bad inputs、IPレート制限）を関連付ける
- リスナールール（HTTPS:443）
  1. `/api/*` → **JWT検証**（Cognito の JWKS で署名・有効期限、`iss`、追加のクレーム `token_use=access`・`client_id` を検証）→ Spring のターゲットグループ（HTTP:8080）。無効なら 401
  2. `/*` → nginx のターゲットグループ（HTTP:80）
  - 現時点で未ログインのまま呼ぶ `/api` はない（新規登録・ログインは Cognito を直接呼ぶため）。必要になったら JWT 検証なしのルールを、より高い優先度で個別に追加する
- ヘルスチェック: nginx は `/healthz`、Spring は `/actuator/health`（ポート8080）。ヘルスチェックはリスナールールを通らないので JWT は不要

## ECS on Fargate
- ECS クラスター1つに、サービスを2つ（フロント、Spring）。各サービスのタスクは 1a・1c に1つずつ（希望数2）
- タスク定義は2つ。ECR のイメージ、CPU/メモリ、環境変数（DB は接続先とシークレットの ARN だけ）、ログ設定（awslogs → CloudWatch Logs）を定義
- フロント（nginx）
  - Dockerfile はマルチステージ：Node.js のイメージで `npm run build` → 成果物を nginx のイメージにコピー
  - React Router のため、見つからないパスは `index.html` を返す（`try_files $uri /index.html;`）
  - `index.html` は `no-cache`（使う前に毎回、更新を確認する）、ハッシュ付きの JS・CSS（`/assets/`）は1年キャッシュ。`/assets/` にないファイルは 404
- Spring
  - REST API（JSON）。ALB の後ろにあるので `server.forward-headers-strategy=framework`
  - `server.shutdown=graceful`（ローリング更新やスケールインで SIGTERM を受けたとき、処理中のリクエストを終えてから止まる。待つのは20秒まで。ECS が強制終了するまでの 30秒より短くする）
  - S3 のリージョンは ap-northeast-1 を明示する（`S3_REGION`、既定値 ap-northeast-1）
  - フロントのコンテナから Spring への通信はないので、Service Connect は使わない
- ECS Exec を有効にし、SSM 経由でコンテナに接続できるようにする（タスクロールに ssmmessages の権限）
- CPU・メモリは、nginx が 0.25 vCPU・0.5GB、Spring が 0.5 vCPU・1GB。JVM のヒープはメモリの 60%（約 615MB）まで（ヒープ以外に 250MB ほど使うため。`backend/Dockerfile`）
- Spring のヘルスチェックは DB の状態も含むので、30秒間隔で5回続けて失敗したら異常とみなす（ローテーション中の1分ほどの接続エラーで、タスクを入れ替えないため）

### IAM の権限
| ロール | 権限 |
|---|---|
| Spring のタスクロール | 写真バケットの `users/*` への GetObject・PutObject・DeleteObject、写真バケットの ARN だけを対象にした `s3:ListBucket`、RDS のシークレット（それだけ）の読み取り、ECS Exec |
| nginx のタスクロール | ECS Exec だけ |
| 実行ロール（nginx・Spring） | 自分のリポジトリからの ECR の pull、ログ出力 |

- `s3:ListBucket` は、存在しないファイルの確認（HeadObject）に S3 が 404 を返すために必要。ないと 403 になり、アップロードされていない写真の完了 API が 400 ではなく 500 を返す。バケット内のファイル名の一覧も取れる権限だが、アプリに一覧を返す処理はない

## 認証（Cognito）
- Cognito ユーザープールでユーザーを管理し、認証機能を Spring で自前実装しない
- ② React の独自画面から Amplify（`aws-amplify/auth`）で Cognito を呼び、トークンを受け取る
- ③ `/api/*` には `Authorization: Bearer <アクセストークン>` を付ける
- ALB が JWT を検証してから Spring へ転送する（トークンはそのまま転送される）
- Spring でも同じ検証を行う（ローカル開発には ALB がないため。また多層防御として）。Spring は NAT 経由で JWKS を取得できる
- Spring はトークンの `sub` で `users.cognito_sub` を検索してユーザーを特定する

## 画像（S3）
- 非公開バケット（Block Public Access）。サウナ画像は本人のみ閲覧可
- ④ 表示: Spring が DB で所有者を確認し、対象ファイルだけ短時間有効な署名付きURL（GET）を発行。ブラウザは `img` の `src` に設定して S3 から直接取得
- ⑤ アップロード: Spring が署名付きURL（PUT、5分）を発行し、ブラウザから S3 へ直接送る
- バケットの CORS は、許可オリジンをアプリのドメインだけにし、メソッドは GET・PUT

## データベース
- RDS for PostgreSQL、プライベートサブネット（DB）、マルチAZ（1a プライマリ、1c スタンバイ、同期レプリケーション）
- インスタンスクラスは db.t4g.micro、ストレージは gp3 20GB（decisions #75）
- 認証情報は RDS が管理する Secrets Manager のシークレットを使い、自動ローテーションする（既定は7日ごと）。Spring は管理ユーザー（sauna）で接続する（decisions #76）
- Spring は AWS Advanced JDBC Wrapper でシークレットを直接読み、認証に失敗したら取り直す。ローテーション後も再起動なしで接続できる（decisions #78）。タスクロールに、このシークレットだけの読み取り権限を付ける

## セキュリティグループ
| SG | インバウンド | アウトバウンド |
|---|---|---|
| ALB | HTTPS:443、HTTP:80（リダイレクト用）← 0.0.0.0/0 | すべて |
| フロント（nginx） | HTTP:80 ← ALB の SG | すべて |
| Spring | HTTP:8080 ← ALB の SG | すべて |
| RDS | PostgreSQL:5432 ← Spring の SG | すべて |

## 運用・監視
- CloudWatch Logs：ECS（nginx・Spring）、RDS のログ・メトリクス（RDS のログの保存期間は1か月）
- VPC Flow Logs → CloudWatch Logs（保存期間は1か月）
- ECS Exec（SSM）で、ログ・設定・環境変数・プロセスを直接確認

## IaC・デプロイ
- AWS CDK（TypeScript）で全リソースを管理（infra/CLAUDE.md）。例外は Route 53 のホストゾーンと AWS Budgets（コンソールで作成。decisions #68・#71）
- ECR は AppStack と別の `EcrStack`。RETAIN にせず、スタックの削除と一緒にイメージごと消す（decisions #73）。push 時に脆弱性スキャンを行い、タグは上書き禁止、新しい順に 30 個だけ残す（decisions #77・#80）
- GitHub Actions（AWSへは OIDC で認証。アクセスキーは保存しない）
  1. PR ごと: frontend の lint・型チェック・テスト、backend のテスト、Docker イメージのビルド
  2. main にマージ（`push-image.yml`）: frontend・backend それぞれ Docker イメージ（prod ステージ）を作成 → ECR に push（タグはコミットのSHA）。動いているアプリは変わらない。イメージは手元ではビルドしない（decisions #73）
  3. デプロイ: デプロイ用ワークフロー（`deploy.yml`）を main で手動で実行（タグを指定）→ GitHub Environments（`dev`）の必須レビュー担当者の承認 → AppStack を `-c imageTag=<タグ>` を変えて `cdk deploy`（ECS サービスが更新される。decisions #79）。ワークフローが更新するのは AppStack だけ（`--exclusively`）。ローリング更新、サーキットブレーカー有効。戻すときは1つ前のタグで実行し直す（DB は戻らない。docs/operations.md）。AWS の環境は dev の1つだけ（decisions #66・#69）
  4. OIDC のロールは2つ: push 用（main ブランチのワークフローからだけ、ECR への push だけ）と、デプロイ用（Environment `dev` のジョブからだけ、CDK の bootstrap のロール `cdk-hnb659fds-*` の引き受けだけ。decisions #80）。アカウント ID・ロールの ARN・ホストゾーン ID は GitHub の Secrets（ログで伏せ字になる）、Cognito の ID は Variables で渡す（decisions #70）
  5. AppStack 以外のスタックに変更があるときだけ、手元で `cdk deploy`（人間が実行する）
  6. Flyway のマイグレーションは Spring の起動時に実行
- **スタック間の値の受け渡し**: 使っている値を、作った側のスタックで変えたり消したりしない
  - CDK が作る Output（名前が `PublishOutput` で始まる）を、使う側が `Fn::GetStackOutput` で読む（`cdk.json` の `defaultCrossStackReferences: weak`）。CloudFormation の Export とは違い、**使われている間も変更・削除が止められない**。消すと、次に使う側を deploy したときに失敗する。値だけ変えると、使う側を deploy し直すまで古い値のままになる
  - 値を変えるときは、作る側 → 使う側（AppStack）の順に両方 deploy する。やめるときは、使う側を先に deploy・削除する
  - 値だけが変わったときは AppStack のテンプレートは変わらないので、`cdk diff` に差分が出ないことがある。deploy の後に、新しい値が使われているか確認する
  - Cognito の ID は、AuthStack が SSM パラメータ（`/sauna-biyori/dev/cognito/...`）に書き、AppStack が deploy のときに読む。これも削除は止められない
- ブランチ・PR の運用は docs/git-strategy.md

## コストの注意（短期公開用）
- 時間単位で常にかかるもの: ALB、NAT Gateway、RDS マルチAZ（2台分）、Fargate タスク4つ、WAF
- 使わない期間は ECS の希望タスク数を0にし、RDS を停止する。公開を終えたら環境ごと削除する（RETAIN のリソースは手動で削除）。手順と費用の目安は docs/operations.md
- AWS Budgets で予算アラートを設定する

## ローカル開発
- 開発環境もすべて Docker コンテナ（db、s3（S3 互換の SeaweedFS）、backend、frontend）。詳細は docs/dev-environment.md
- frontend・backend の Dockerfile は開発用（dev）と本番用（prod）のステージを持ち、ECS では prod ステージのイメージを使う
- Cognito はローカルで再現できないので、AWS 上の dev 用ユーザープールを使う
