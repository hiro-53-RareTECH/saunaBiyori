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
リポジトリは Public なので、AWS のアカウント ID・Route 53 のホストゾーン ID・Cognito の ID はリポジトリに書かない。ローカルは `.env` と `cdk -c`、CI はアカウント ID を含む値（アカウント ID、OIDC のロールの ARN）とホストゾーン ID を Secrets、Cognito の ID を Variables で渡す（decisions #70）。
イメージは手元でビルドせず、GitHub Actions で作って ECR に push する（decisions #73）。
5-5 からは、どの `cdk` コマンドにも `-c imageTag` と `-c hostedZoneId` が必要（5-3・5-4 の手順のコマンドは、当時のもの）。

- [x] 5-1 `feature/prod-readiness`: アプリ側の本番準備（AWS には何も作らない）
  - frontend: nginx.conf（try_files、/healthz）と prod ステージの確認、キャッシュ設定（`index.html` は no-cache、`/assets/` は長期キャッシュ）
  - backend: /actuator/health、ALB 配下の設定（forward-headers・graceful shutdown）、DB 認証情報のローテーション対応
  - docker compose の prod-like プロファイルで nginx + Spring を確認
  - 細かい設定は decisions #78
- [x] 5-2 `feature/ci`: デプロイの前提になる CI の見直し（PR ごとの CI は 0章で作成済み）
  - prod イメージのビルドに Cognito の ID（`VITE_*`）を GitHub の Variables から渡せるようにする
  - infra の `cdk synth`（ダミーの context）を CI で確認、秘密情報のスキャンを追加（Public リポジトリのため）
  - 全ジョブが成功したら成功する `ci-ok` を追加し、main の必須チェックをこれだけにする（decisions #74）
- [x] 5-3 `feature/infra-network-data`: NetworkStack（VPC、NAT 1台、S3エンドポイント、Flow Logs）、DataStack（RDS マルチAZ、Secrets Manager ローテーション、写真バケット）
  - [x] コードとテスト、`cdk synth`、空のテンプレートとの `cdk diff`（細かい設定は decisions #75・#76）
  - [x] `cdk deploy` とデプロイ後の確認（下の手順。終わったら 5-3 にチェックを付ける）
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
  - **やめるときの注意**（詳しい手順は `docs/operations.md`）
    - RDS の停止は最長7日で、過ぎると自動で起動して課金が再開する。NAT Gateway は停止できない（止めるには削除する）
    - RDS と写真バケットは RETAIN なので、`cdk destroy` では消えず課金が続く。RDS が残っていると SG・サブネット・VPC も削除できないので、先に RDS の削除保護を外して手動で削除してから、Data → Network の順に destroy する。DB サブネットグループ・写真バケット・`/aws/rds/instance/` のロググループも手動で削除する
- [x] 5-4 `feature/ecr-image-push`: EcrStack（ECR のリポジトリ frontend・backend、RETAIN にしない）、GitHub の OIDC プロバイダーと push 用ロール（main ブランチからだけ、ECR への push だけ）、main へのマージでイメージ（prod ステージ）を作成して ECR に push するワークフロー（タグはコミットの SHA）
  - [x] コードとテスト、`cdk synth`、空のテンプレートとの `cdk diff`（細かい設定は decisions #77）
  - [x] deploy・GitHub の設定・最初のイメージの push（下の手順。終わったら 5-4 にチェックを付ける）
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
- [x] 5-5 `feature/infra-app`: AppStack（ECS 2サービス、ALB のルールと JWT 検証、ACM（DNS 検証）、WAF、Route 53 の Alias レコード）。ECR にイメージがある状態で、最初から希望タスク数 2 で作る
  - [x] コードとテスト、`cdk synth`、空のテンプレートとの `cdk diff`（細かい設定は decisions #79）
  - [x] `cdk deploy` とデプロイ後の確認（下の手順。終わったら 5-5 にチェックを付ける）
  - **deploy の手順**（人間が行う。deploy が終わった時点から課金される）
    1. PR をマージし、GitHub の Actions で「Push images」の2つのジョブが成功するのを待つ。値を変数に入れる（ホストゾーン ID は、表示された `/hostedzone/` より後ろ）
       ```bash
       git switch main && git pull
       export AWS_REGION=ap-northeast-1
       TAG=$(git rev-parse HEAD); echo "$TAG"
       ```
       ```bash
       aws route53 list-hosted-zones-by-name --dns-name sauna-biyori.com --max-items 1 --query 'HostedZones[0].[Name,Id]' --output text --profile sauna-dev
       ```
       ```bash
       ZONE=<ホストゾーン ID>
       ```
    2. そのタグのイメージが、ECR の両方のリポジトリにあることを確認する（SHA が2回表示されればよい）
       ```bash
       for app in frontend backend; do
         aws ecr describe-images --repository-name "sauna-biyori-dev-$app" --image-ids imageTag="$TAG" --query 'imageDetails[0].imageTags[0]' --output text --profile sauna-dev
       done
       ```
    3. ネームサーバーの切り替えが反映されていることを確認する。Route 53 の `awsdns` の名前が4つ出ればよい。出ないうちに deploy すると、証明書の検証が終わらずに止まる
       ```bash
       dig +short NS sauna-biyori.com
       ```
    4. GitHub の Variables に登録した Cognito の ID（frontend のイメージに入っている値）が、AuthStack の出力と同じことを確認する。違うと、ログインできても全 API が 401 になる
       ```bash
       aws cloudformation describe-stacks --stack-name SaunaBiyori-dev-Auth --query 'Stacks[0].Outputs[?starts_with(OutputKey,`UserPool`)].[OutputKey,OutputValue]' --output table --profile sauna-dev
       ```
    5. 差分を確認する
       ```bash
       cd infra && npm ci && npm run build && npm test
       npx cdk diff -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE" --profile sauna-dev
       ```
       出てよい差分は次のものだけ。

       | スタック | 出てよい差分 |
       |---|---|
       | Network・Data・Ecr | `[+] Output Publish/Output...` が4つずつ |
       | Auth | `[+] AWS::SSM::Parameter` が2つ |
       | App | すべて `[+]`（新しいスタック） |

       **次のどれかが1つでも出たら、deploy しないで止める**
       - `[-]`（削除）。リソースでも Output でも
       - `[~]`（変更）。とくに `replace`・`may be replaced`・`requires replacement`（置き換え）、`destroy`・`orphan`
       - Network・Data・Ecr に、Output 以外の `[+]`
       - Auth に、`AWS::SSM::Parameter` 2つ以外の `[+]`
       - IAM やセキュリティグループの変更の表（`IAM Statement Changes`・`Security Group Changes`）が、App 以外に出る

       これは初めての deploy の基準。2回目からは、`imageTag` を変えると App の `AWS::ECS::TaskDefinition` に置き換え（`replace`）、`AWS::ECS::Service` に `[~]`、`Output ImageTag` に `[~]` が出るのが正常で、ほかの4つのスタックには差分が出ない
    6. deploy する。Auth・Network・Data・Ecr に 5 の差分が先に入り、最後に App が作られる。証明書の検証と ECS の起動に時間がかかる
       ```bash
       npx cdk deploy -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE" --profile sauna-dev SaunaBiyori-dev-App
       ```
  - **うまくいかないとき**
    - 証明書（`AWS::CertificateManager::Certificate`）で止まる: 3 のネームサーバーを確認する
    - ECS サービスで失敗してロールバックした: 初めての deploy では、ロググループもロールバックで消える。やり直すときは、作成中に CloudWatch Logs（ロググループ名に `SpringLogGroup`）を見る。スタックが `ROLLBACK_COMPLETE` のままなら、AppStack だけを削除してから deploy し直す（AppStack にデータはない）
  - **デプロイ後に確認すること**
    1. 2つのサービスが、2タスクとも動いている（`Desired` と `Running` が 2）
       ```bash
       CLUSTER=$(aws cloudformation describe-stacks --stack-name SaunaBiyori-dev-App --query "Stacks[0].Outputs[?OutputKey=='ClusterName'].OutputValue" --output text --profile sauna-dev)
       aws ecs describe-services --cluster "$CLUSTER" --services $(aws ecs list-services --cluster "$CLUSTER" --query 'serviceArns' --output text --profile sauna-dev) --query 'services[].{Name:serviceName,Desired:desiredCount,Running:runningCount,Rollout:deployments[0].rolloutState}' --output table --profile sauna-dev
       ```
    2. 画面が 200、HTTP は HTTPS へ 301、トークンなしの `/api` と、でたらめなトークンの `/api` が 401
       ```bash
       curl -s -o /dev/null -w '%{http_code}\n' https://sauna-biyori.com/
       curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://sauna-biyori.com/
       curl -s -o /dev/null -w '%{http_code}\n' https://sauna-biyori.com/api/profile
       curl -s -o /dev/null -w '%{http_code}\n' -H 'Authorization: Bearer x.y.z' https://sauna-biyori.com/api/profile
       ```
    3. スマホで https://sauna-biyori.com を開き、新規登録 → 確認コード → ログイン → 写真つきの記録の作成 → 一覧と閲覧で写真が見えることまで確認する。感想には 500文字近い日本語を入れ、保存できる（WAF に止められない）ことも見る
    4. アップロードしていない写真の完了 API が **400** を返す（500 なら `s3:ListBucket` が効いていない）。PC のブラウザでログインし、開発者ツールの Network で `/api/profile` のリクエストの `Authorization` から `Bearer ` より後ろをコピーして使う（30分で期限切れ。人に渡さない）
       ```bash
       TOKEN='<コピーしたトークン>'
       ```
       ```bash
       ID=$(curl -s -X POST https://sauna-biyori.com/api/photos/upload-url -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"contentType":"image/jpeg","size":1000}' | sed -E 's/.*"photoId":([0-9]+).*/\1/')
       curl -s -w '\n%{http_code}\n' -X POST "https://sauna-biyori.com/api/photos/$ID/complete" -H "Authorization: Bearer $TOKEN"
       unset TOKEN
       ```
    5. DB のパスワードをローテーションしても、アプリが使える（5-1 の対応を実際の AWS で確かめる）。実行後、40分ほどおいて（接続は最長30分で作り直される）、一覧が開けることと、1 の `Running` が 2 のままなことを確認する
       ```bash
       DB=$(aws cloudformation describe-stacks --stack-name SaunaBiyori-dev-Data --query "Stacks[0].Outputs[?OutputKey=='DatabaseInstanceIdentifier'].OutputValue" --output text --profile sauna-dev)
       aws rds modify-db-instance --db-instance-identifier "$DB" --rotate-master-user-password --apply-immediately --query 'DBInstance.MasterUserSecret.SecretStatus' --output text --profile sauna-dev
       ```
    6. もう一度、deploy の手順 5 の `cdk diff` を実行し、差分がない
    7. 全体の月額の費用の目安（約 $193。内訳は docs/operations.md「月額の費用の目安」）を見て、AWS Budgets の予算額が足りるか確認する
- [ ] 5-6 `feature/deploy-workflow`: 手動実行のデプロイ用ワークフロー（`.github/workflows/deploy.yml`）、デプロイ用ロール（Environment `dev` のジョブからだけ）、運用の手順（`docs/operations.md`）
  - [x] コードとテスト、`cdk synth`、前のテンプレートとの `cdk diff`、ワークフローの静的チェック（actionlint）（細かい設定は decisions #80）
  - [ ] deploy・GitHub の設定・ワークフローの確認（下の手順。終わったら 5-6 にチェックを付ける）
  - **手順**（人間が行う。1〜3 は PR のブランチを取得して行い、**3 が終わってからマージする**）
    1. GitHub の Settings → Environments → New environment で `dev` を作る。**ロールの deploy より先に行う**（設定のない `dev` は承認なしで使えるため）

       | 設定 | 値 |
       |---|---|
       | Required reviewers | 自分 |
       | Prevent self-review | オフ（オンにすると、自分で実行したものを自分で承認できない） |
       | Allow administrators to bypass configured protection rules | オフ |
       | Deployment branches and tags | Selected branches and tags → `main` だけ |
    2. デプロイ用ロールを deploy する。まず変数を入れる
       ```bash
       export AWS_PROFILE=sauna-dev AWS_REGION=ap-northeast-1
       TAG=$(aws cloudformation describe-stacks --stack-name SaunaBiyori-dev-App --query "Stacks[0].Outputs[?OutputKey=='ImageTag'].OutputValue" --output text)
       ZONE=$(aws route53 list-hosted-zones-by-name --dns-name sauna-biyori.com --max-items 1 --query 'HostedZones[0].Id' --output text | sed 's|/hostedzone/||')
       echo "$TAG / $ZONE"
       ```
       差分を確認する。Ecr に、`[+]` が3つ（`AWS::IAM::Role`・`AWS::IAM::Policy`・`Output DeployRoleArn`）と、2つの `AWS::ECR::Repository` の `[~]`（`LifecyclePolicy` の 10 → 30）だけが出る。ほかのスタックには差分がない。違うものが出たら、deploy しないで止める
       ```bash
       cd infra && npm ci && npm run build && npm test
       npx cdk diff -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
       ```
       ```bash
       npx cdk deploy SaunaBiyori-dev-Ecr --exclusively -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
       ```
    3. GitHub の Settings → Environments → `dev` → Environment secrets に登録する（承認されたジョブだけが読める）。`AWS_ACCOUNT_ID` は、5-4 で登録した Repository の Secrets をそのまま使う。今回、Variables に追加するものはない

       | 名前 | 値 |
       |---|---|
       | `AWS_DEPLOY_ROLE_ARN` | 2 の最後に表示された `DeployRoleArn` |
       | `HOSTED_ZONE_ID` | 2 の `$ZONE`（`Z` から始まる部分だけ） |
    4. PR を main にマージし、Actions の「Push images」の2つのジョブが成功するのを待つ
    5. **今動いている SHA で実行し、何も変わらないことを確認する**。Actions →「Deploy」→「Run workflow」で、ブランチは `main`、SHA は `1fea37f9692c8180253e6bf56d4bfa9b4eaa224d`（2 の `$TAG` と同じはず）を入れ、「Review deployments」で承認する
       - 承認するまで始まらない
       - サマリーの `cdk diff` が、5つのスタックとも「差分なし」
       - デプロイ前と後の `ImageTag` が同じ
    6. **元に戻す手順を確認する**。SHA に `2327f3b68520550de6cc1ca7a606f42662c67bfc`（5-1）を入れて、同じように実行する
       - 5-1 と今のイメージの違いは JVM のヒープの割合だけで、マイグレーションの違いはない（次のコマンドで何も出ない）。これより前の `f445557` は、DB のパスワードのローテーションに対応していないので使わない
         ```bash
         git diff --name-status 2327f3b68520550de6cc1ca7a606f42662c67bfc 1fea37f9692c8180253e6bf56d4bfa9b4eaa224d -- backend/src/main/resources/db/migration
         ```
       - App の差分は、`AWS::ECS::TaskDefinition` 2つの置き換え、`AWS::ECS::Service` 2つの `[~]`、`Output ImageTag` の `[~]` だけ
       - 終わったら、サマリーの「デプロイ後の ImageTag」が `2327f3b…` になり、画面が開いてログインと一覧の表示ができる
    7. **最新の main へデプロイし直す**。4 でイメージができた最新の SHA を調べ、それを入れて実行する
       ```bash
       git switch main && git pull && git rev-parse HEAD
       ```
       - サマリーの「デプロイ後の ImageTag」が、その SHA になる
       - docs/operations.md「スマホの実機での確認」のチェックリストを行う
    8. 手元で差分がないことを確認する
       ```bash
       TAG=$(aws cloudformation describe-stacks --stack-name SaunaBiyori-dev-App --query "Stacks[0].Outputs[?OutputKey=='ImageTag'].OutputValue" --output text)
       cd infra && npm ci && npx cdk diff -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
       ```
  - **うまくいかないとき**
    - 「Not authorized to perform sts:AssumeRoleWithWebIdentity」: `AWS_DEPLOY_ROLE_ARN` が push 用のロールになっていないか、Environments の名前が `dev` かを確認する
    - 承認を求められずに始まった: すぐに実行をキャンセルし、1 の設定を確認する
    - 実行が始まらず待ったまま: 前の「Deploy」が承認待ちで残っていないか確認する

## 6. 運用
- [ ] S3 にあって DB にない孤立ファイルの掃除（定期処理）（記録の削除などで S3 の削除に失敗したもの。ERROR ログ「S3 のオブジェクトを削除できませんでした」で見つかる。decisions #60）。アップロードしたがプロフィールに設定しなかった画像（`users/{id}/profile/` のうち users.profile_image_key にないもの。decisions #62）も対象
