# 実装の順番

上から順に1つずつ、DB・API・画面・テストまで完成させる。終わったらチェックを付ける。

## 0. 土台
- [x] モノレポの作成（frontend / backend / infra / docs）、.gitignore、.env.example
- [x] frontend・backend の Dockerfile（dev / build / prod ステージ。Java・Node は LTS で固定）
- [x] compose.yaml（db、s3、s3-init、backend、frontend。healthcheck、ボリューム、prod-like プロファイル）
- [x] `docker compose up --build` だけで画面と API が動くことを確認し、README.md の手順で起動できるか確かめる
- [x] backend: Spring Boot のひな形、Flyway の V1__init.sql（docs/er.md の全テーブル）、ヘルスチェック
- [x] frontend: Vite + React + TypeScript、ESLint、Vitest、React Router、TanStack Query、Viteのproxy
- [x] 共通のデザイン（色・フォント・ボタン・入力欄）を docs/screens/*.png から作る（Tailwind の `@theme`。確認用の仮画面は 1章で Start に置き換える）
- [x] GitHub のリポジトリ作成と公開（public。main の保護ルールを使うため。docs/decisions.md #34）
- [x] main の保護ルール（直接 push の禁止、PR 必須、CI が通らないとマージ不可、force push・削除の禁止。docs/git-strategy.md。GitHub のルールセット「mainの保護」）
- [x] PR ごとの CI（GitHub Actions: frontend の lint・型チェック・テスト、backend のテスト、Docker イメージのビルド。infra の型チェック・テストも追加。`.github/workflows/ci.yml`）

## 1. 認証
- [x] infra: dev 用の Cognito ユーザープールだけ先に作る（AuthStack。deploy は人間が行い、出力の ID を `.env` に記入）
- [x] frontend: Amplify の設定、Start / Login / SignUp / SignUpConfirm、RequireAuth（/records は仮画面と仮のログアウト。2章・4章で置き換える）
- [x] backend: JWT 検証（SecurityConfig、JwtDecoder）、CurrentUserResolver
- [x] backend: 共通のエラーレスポンス（`common/` の `@RestControllerAdvice`。docs/api.md の `{message, errors}` の形。0章の時点では Spring の既定の形）
- [x] POST・GET /api/profile（backend）
- [x] frontend: ensureProfile()（GET /api/profile が 404 なら POST）
- [x] PasswordReset / NewPassword / PasswordChanged

## 2. サウナ記録（写真なし）
- [x] 作成（POST）と閲覧（GET /{id}）（写真なし。編集・削除・お気に入りのボタンは無効のまま表示。decisions #50〜#52）
- [x] 一覧（並び替え・ページ送り）（範囲外のページは最後のページ。カードのボタンは表示だけ。decisions #53・#54）
- [x] 編集（PUT）と削除（DELETE）（確認ダイアログ。削除で空になったページは1つ前へ。decisions #55）
- [x] お気に入り（PUT / DELETE）（結果を待たずに表示を切り替え、失敗したら元に戻す。お気に入り優先の並びでは一覧を取り直す。decisions #56）

## 3. 写真
写真なしで仮にしている箇所（コードは「3章」で検索できる。直したら decisions #50・#55 に「3章で解消」と追記する）:
- ~~backend: `SaunaRecordListResponse`（thumbnailUrl は常に null）~~（#59 で解消）、~~`SaunaRecordService` の delete（S3 の削除）~~（#60 で解消）
- ~~frontend: RecordList・RecordDetail の `PhotoPlaceholder`~~（#59 で解消）、~~`api/records.ts` の削除のコメント~~（#60 で解消）
- ~~docs: api.md の削除の備考（「3章で実装」）~~（#60 で解消）

- [x] 署名付きURLの発行と完了確認（ローカルは compose の s3 サービス＝SeaweedFS。backend のみ。Content-Length は署名せず complete で確認、違反は削除して 400。テストは実物の s3。decisions #57）
- [x] 作成・編集画面の写真選択、並び替え、サムネイル（photoIds の検証と sort_order、編集で外した写真は DB とコミット後に S3 から削除、Record の photos は署名付きURL、編集画面は既存の写真を表示。decisions #58）
- [x] 一覧・閲覧画面での表示と thumbnailUrl（N+1 にならないこと）（サムネイルはページ分を1クエリ、閲覧は横スクロールと点、期限切れの画像は取り直す。decisions #59）
- [x] 削除時の S3 オブジェクト削除、使われなかった写真の定期削除（S3 はコミット後に削除し、失敗は ERROR ログで孤立ファイルとして残る。定期削除は `@Scheduled` で PENDING・未紐づけの24時間経過分を1文で削除、同時に2回動いても安全。decisions #60）

## 4. マイページ
注意: プロフィール画像は写真と同じ仕組み（decisions #61）で作る。api.md の「画像設定」は存在・サイズの確認だけ書いてあり、Content-Type の確認（写真の complete と同じ）を入れるかは実装前に確認する
注意: totalCount は記録の件数なので、記録の作成・削除のあとにプロフィールのキャッシュも古い扱いにする

- [x] プロフィールの表示・編集、総記録数（ログアウトも正式なボタンに置き換え済み）
- [x] プロフィール画像（選んだらすぐアップロードして設定、古い画像はコミット後に S3 から削除、削除は確認ダイアログ。decisions #62）
- [x] メールアドレス変更（確認コード）、パスワード変更、ログアウト（frontend だけ。確認まで元のメールアドレスを表示、Cognito のエラーは日本語。decisions #63）

## 5. AWSへのデプロイ
AWS に作る環境は dev の1つだけで、https://sauna-biyori.com で公開する（www は使わない。decisions #66〜#73）。1ブランチ = 下の1項目。上から順に進める。
リポジトリは Public なので、AWS のアカウント ID・Route 53 のホストゾーン ID・Cognito の ID はリポジトリに書かない。ローカルは `.env` と `cdk -c`、CI はアカウント ID を含む値（アカウント ID、OIDC のロールの ARN）を Secrets、Cognito の ID を Variables で渡す（decisions #70）。
イメージは手元でビルドせず、GitHub Actions で作って ECR に push する（decisions #73）。

- [x] 5-1 `feature/prod-readiness`: アプリ側の本番準備（AWS には何も作らない）
  - frontend: nginx.conf（try_files、/healthz）と prod ステージの確認、キャッシュ設定（`index.html` は no-cache、`/assets/` は長期キャッシュ）
  - backend: /actuator/health、ALB 配下の設定（forward-headers・graceful shutdown）、DB 認証情報のローテーション対応
  - docker compose の prod-like プロファイルで nginx + Spring を確認
  - 細かい設定は decisions #78
- [x] 5-2 `feature/ci`: デプロイの前提になる CI の見直し（PR ごとの CI は 0章で作成済み）
  - prod イメージのビルドに Cognito の ID（`VITE_*`）を GitHub の Variables から渡せるようにする
  - infra の `cdk synth`（ダミーの context）を CI で確認、秘密情報のスキャンを追加（Public リポジトリのため）
  - 全ジョブが成功したら成功する `ci-ok` を追加し、main の必須チェックをこれだけにする（decisions #74）
- [ ] 5-3 `feature/infra-network-data`: NetworkStack（VPC、NAT 1台、S3エンドポイント、Flow Logs）、DataStack（RDS マルチAZ、Secrets Manager ローテーション、写真バケット）
  - [x] コードとテスト、`cdk synth`、空のテンプレートとの `cdk diff`（細かい設定は decisions #75・#76）
  - [ ] `cdk deploy` とデプロイ後の確認（下の手順。終わったら 5-3 にチェックを付ける）
  - ブランチでは `cdk diff` まで。**`cdk deploy`（人間が行う）の前提条件**（decisions #71）:
    - AWS Budgets の予算アラートを設定済み（開発者がコンソールで設定）
    - ドメインの登録とネームサーバーの Route 53 への切り替えが終わり、すぐ 5-4・5-5 に進められる
  - **deploy の手順**（人間が行う。AWS にログインした状態で、リージョンは ap-northeast-1。deploy が終わった時点から課金される）
    1. PostgreSQL 18 のマイナーバージョンを確認する。`EngineVersion` は `18` とだけ指定しているので、ここで出る既定のバージョンで作られる
       ```bash
       export AWS_REGION=ap-northeast-1
       PG=$(aws rds describe-db-engine-versions --engine postgres --engine-version 18 --default-only \
         --query 'DBEngineVersions[0].EngineVersion' --output text); echo "$PG"
       ```
    2. そのバージョンを db.t4g.micro・gp3・マルチAZ で作れることを確認する。`MultiAZ` が `True` で、`AZ` に 1a と 1c の両方があればよい。空や `False` なら deploy せず、インスタンスクラスを決め直す
       ```bash
       aws rds describe-orderable-db-instance-options --engine postgres --engine-version "$PG" \
         --db-instance-class db.t4g.micro --query "OrderableDBInstanceOptions[?StorageType=='gp3'].{MultiAZ:MultiAZCapable,AZ:join(',',AvailabilityZones[].Name)}" --output table
       ```
    3. 実環境との差分を確認する。Network と Data は追加だけ、Auth は差分なしになる。Auth に差分が出たら止めて確認する
       ```bash
       cd infra && npm ci && npm run build && npm test
       npx cdk diff -c env=dev
       ```
    4. deploy する（Network → Data の順に作られる。RDS のマルチAZ の作成には時間がかかる）
       ```bash
       npx cdk deploy -c env=dev SaunaBiyori-dev-Network SaunaBiyori-dev-Data
       ```
  - **デプロイ後に確認すること**
    1. NAT Gateway が1台だけで `available`
       ```bash
       aws ec2 describe-nat-gateways --filter Name=state,Values=pending,available \
         --query 'NatGateways[].[Tags[?Key==`Name`]|[0].Value,State]' --output table
       ```
    2. RDS が `available`、マルチAZ、パブリックアクセスなし、削除保護あり
       ```bash
       DB=$(aws cloudformation describe-stacks --stack-name SaunaBiyori-dev-Data \
         --query "Stacks[0].Outputs[?OutputKey=='DatabaseInstanceIdentifier'].OutputValue" --output text)
       aws rds describe-db-instances --db-instance-identifier "$DB" --output table \
         --query 'DBInstances[0].{Status:DBInstanceStatus,Version:EngineVersion,MultiAZ:MultiAZ,Primary:AvailabilityZone,Standby:SecondaryAvailabilityZone,Public:PubliclyAccessible,Protected:DeletionProtection}'
       ```
    3. RDS のシークレットの自動ローテーションが有効（パスワードは表示しない）
       ```bash
       aws secretsmanager describe-secret --secret-id "$(aws rds describe-db-instances --db-instance-identifier "$DB" \
         --query 'DBInstances[0].MasterUserSecret.SecretArn' --output text)" \
         --query '{Rotation:RotationEnabled,Days:RotationRules.AutomaticallyAfterDays,Next:NextRotationDate}'
       ```
    4. RDS のロググループの保存期間が 30 日
       ```bash
       aws logs describe-log-groups --log-group-name-prefix "/aws/rds/instance/$DB/" \
         --query 'logGroups[].[logGroupName,retentionInDays]' --output table
       ```
    5. 写真バケットが、パブリックアクセスを4項目ともブロックし、CORS の許可オリジンが https://sauna-biyori.com だけ
       ```bash
       BUCKET=$(aws cloudformation describe-stacks --stack-name SaunaBiyori-dev-Data \
         --query "Stacks[0].Outputs[?OutputKey=='PhotoBucketName'].OutputValue" --output text)
       aws s3api get-public-access-block --bucket "$BUCKET"
       aws s3api get-bucket-cors --bucket "$BUCKET"
       ```
    6. もう一度 `npx cdk diff -c env=dev` を実行し、差分がない
    - RDS への接続の確認は、Spring を動かす 5-5 で行う（DB サブネットには外から入れない）
  - **やめるときの注意**（詳しい手順は 5-6 の `docs/operations.md`）
    - RDS の停止は最長7日で、過ぎると自動で起動して課金が再開する。NAT Gateway は停止できない（止めるには削除する）
    - RDS と写真バケットは RETAIN なので、`cdk destroy` では消えず課金が続く。RDS が残っていると SG・サブネット・VPC も削除できないので、先に RDS の削除保護を外して手動で削除してから、Data → Network の順に destroy する。DB サブネットグループ・写真バケット・`/aws/rds/instance/` のロググループも手動で削除する
- [ ] 5-4 `feature/ecr-image-push`: EcrStack（ECR のリポジトリ frontend・backend、RETAIN にしない）、GitHub の OIDC プロバイダーと push 用ロール（main ブランチからだけ、ECR への push だけ）、main へのマージでイメージ（prod ステージ）を作成して ECR に push するワークフロー（タグはコミットの SHA）
  - [x] コードとテスト、`cdk synth`、空のテンプレートとの `cdk diff`（細かい設定は decisions #77）
  - [ ] deploy・GitHub の設定・最初のイメージの push（下の手順。終わったら 5-4 にチェックを付ける）
  - **5-3 の deploy やドメインの登録を待たずに deploy してよい**（ほかのスタックに依存しない。費用は ECR に保存したイメージの分だけ）
  - **手順**（人間が行う。AWS にログインした状態で、リージョンは ap-northeast-1。1〜4 は PR のブランチを取得して行い、**4 が終わってからマージする**）
    1. GitHub の OIDC プロバイダーがアカウントにまだないことを確認する。何も表示されなければよい。表示されたら deploy せず、既存のものを使う形にコードを直す（1つのアカウントに同じ URL のものは1つしか作れない）
       ```bash
       export AWS_REGION=ap-northeast-1
       aws iam list-open-id-connect-providers --query "OpenIDConnectProviderList[?contains(Arn, 'token.actions.githubusercontent.com')]" --output text
       ```
    2. OIDC の `sub` が、想定した形式であることを確認する。`repo:hiro-53-RareTECH@194663299/saunaBiyori@1493845438` と表示されればよい（末尾に `:` が付いていてもよい）。違うものが出たら deploy せず、`infra/lib/config.ts` の `GITHUB_MAIN_SUBJECT` を見直す
       ```bash
       gh api repos/hiro-53-RareTECH/saunaBiyori/actions/oidc/customization/sub --jq .sub_claim_prefix
       ```
    3. 差分を確認して deploy する。リポジトリ2つ、OIDC プロバイダー、ロールとポリシーの追加だけになる。最後に表示される `ImagePushRoleArn` を次で使う
       ```bash
       cd infra && npm ci && npm run build && npm test
       npx cdk diff -c env=dev SaunaBiyori-dev-Ecr
       npx cdk deploy -c env=dev SaunaBiyori-dev-Ecr
       ```
    4. GitHub の Settings → Secrets and variables → Actions に、Repository の Secrets と Variables として登録する（Environment のほうに登録すると読めない）

       | 種類 | 名前 | 値 |
       |---|---|---|
       | Secrets | `AWS_ACCOUNT_ID` | AWS のアカウント ID（12桁の数字） |
       | Secrets | `AWS_ECR_PUSH_ROLE_ARN` | 3 の `ImagePushRoleArn` |
       | Variables | `VITE_USER_POOL_ID` | `.env` の `USER_POOL_ID`（5-2 で登録済みなら不要） |
       | Variables | `VITE_USER_POOL_CLIENT_ID` | `.env` の `USER_POOL_CLIENT_ID`（5-2 で登録済みなら不要） |
    5. PR を main にマージする。GitHub の Actions で「Push images」の2つのジョブ（frontend・backend）が成功することを確認する
    6. ECR の両方のリポジトリに、main の最新のコミットの SHA のタグがあることを確認する
       ```bash
       git switch main && git pull && git rev-parse HEAD
       for app in frontend backend; do
         aws ecr describe-images --repository-name "sauna-biyori-dev-$app" \
           --query 'imageDetails[].{Tag:imageTags[0],Pushed:imagePushedAt,Scan:imageScanStatus.status,Findings:imageScanFindingsSummary.findingSeverityCounts}' --output json
       done
       ```
  - うまくいかないとき: 設定を直したら、Actions の画面で失敗したジョブを再実行する（push 済みのほうは飛ばされる）。「Not authorized to perform sts:AssumeRoleWithWebIdentity」は、`sub` の形式（2）かロールの ARN（4）が違う
- [ ] 5-5 `feature/infra-app`: AppStack（ECS 2サービス、ALB のルールと JWT 検証、ACM（DNS 検証）、WAF、Route 53 の Alias レコード）。ECR にイメージがある状態で、最初から希望タスク数 2 で作る
  - ホストゾーンはコンソールで作成済みのものを `HostedZone.fromHostedZoneAttributes`（ID とドメイン名）で参照する（CDK では作らない）
  - **前提条件**: 5-1 の DB パスワードのローテーション対応が終わっていること（RDS が管理するシークレットは既定で7日ごとに変わり、対応がないと Spring が DB に接続できなくなる）
  - Spring のタスクには `SPRING_PROFILES_ACTIVE=aws`・`DB_HOST`・`DB_SECRET_ARN` を渡し、タスクロールに RDS のシークレットの読み取り権限を付ける。使うイメージは 5-1 のマージ以降の SHA にする。ローテーション中の起動では DB への接続を最大2分待つので、ヘルスチェックの猶予期間はそれより長くする（decisions #78）
  - ホストゾーン ID を `-c` で受け取る仕組み（`lib/config.ts`）。`fromLookup` は使わない（decisions #70）。CI の `cdk synth` にはダミーの値を渡す
  - 検討事項: Cognito の ID の受け渡し。スタック間参照は使わず、AuthStack が SSM パラメータストアに ID を書き、AppStack がそれを読む案（`-c` で渡す案と比べて決める）
  - 検討事項: AppStack で最初に使うイメージのタグの渡し方と、5-6 のワークフローでタスク定義を更新したあとに `cdk deploy` で古いタグに戻らないようにする方法
- [ ] 5-6 `feature/deploy-workflow`: 手動実行のデプロイ用ワークフロー（タグを指定して ECS を更新。GitHub の Environments（`dev`）の必須レビュー担当者の承認を挟む。1つ前のタグで戻せる）、デプロイ用ロール（Environment `dev` のジョブからだけ）、運用の手順（`docs/operations.md`：ECS Exec での接続、使わない期間の停止、公開終了時の削除）
  - 検討事項: ECR は新しい順に 10 個しか残さず、docs だけのマージでもイメージが増える。デプロイしないままマージを重ねると、動いているイメージが ECR から消え、ECS がタスクを起動し直せなくなる（1つ前のタグにも戻せない）。残す数を増やす、docs だけのマージではイメージを作らない、などから決める

## 6. 運用
- [ ] S3 にあって DB にない孤立ファイルの掃除（定期処理）（記録の削除などで S3 の削除に失敗したもの。ERROR ログ「S3 のオブジェクトを削除できませんでした」で見つかる。decisions #60）。アップロードしたがプロフィールに設定しなかった画像（`users/{id}/profile/` のうち users.profile_image_key にないもの。decisions #62）も対象
