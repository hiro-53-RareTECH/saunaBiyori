# 運用の手順（AWS の dev 環境、https://sauna-biyori.com）

コマンドはすべて人間が手元で実行する。構成は docs/architecture.md、決めた理由は docs/decisions.md。

| やりたいこと | 節 |
|---|---|
| 新しいバージョンを公開する・元に戻す | [1](#1-デプロイと元に戻す手順) |
| コンテナの中やログを見る | [2](#2-コンテナとログの確認) |
| DB のパスワードのローテーション | [3](#3-db-のパスワードのローテーション) |
| しばらく使わないので費用を下げる | [4](#4-使わない期間に費用を下げる) |
| 公開を終えて片付ける | [5](#5-公開を終えるときの片付け) |
| ドメインの確認 | [6](#6-ドメインの確認お名前com) |
| スマホで動作を確認する | [7](#7-スマホの実機での確認) |
| 費用の目安 | [8](#8-月額の費用の目安) |

## 0. 準備（ターミナルを開くたびに実行する）
AWS にログインした状態で、リポジトリのルートで実行する。以降のコマンドは、ここで入れた変数を使う。
```bash
export AWS_PROFILE=sauna-dev AWS_REGION=ap-northeast-1
output() { aws cloudformation describe-stacks --stack-name "SaunaBiyori-dev-$1" --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue" --output text; }
TAG=$(output App ImageTag)
ZONE=$(aws route53 list-hosted-zones-by-name --dns-name sauna-biyori.com --max-items 1 --query 'HostedZones[0].Id' --output text | sed 's|/hostedzone/||')
echo "TAG=$TAG / ZONE=$ZONE"
```
`TAG` が 40桁の SHA、`ZONE` が `Z` で始まる ID になっていればよい。認証のエラーが出たら、AWS にログインし直してからやり直す。

`cdk` 以外のコマンド（2〜5 の節）を使うときは、続けて次も実行する。
```bash
CLUSTER=$(output App ClusterName); FRONTEND=$(output App FrontendServiceName); SPRING=$(output App SpringServiceName)
DB=$(output Data DatabaseInstanceIdentifier); BUCKET=$(output Data PhotoBucketName)
echo "$CLUSTER / $FRONTEND / $SPRING / $DB / $BUCKET"
```

### 手元で cdk を実行する前に
1. 上の準備で `TAG` と `ZONE` を入れる。**「Deploy」を実行した後は、同じターミナルでも `TAG` を取り直す**。古い `TAG` のまま AppStack を deploy すると、前のイメージに戻ってしまう
   ```bash
   TAG=$(output App ImageTag); echo "$TAG"
   ```
2. 最新の main にする（ブランチの変更を deploy する前の確認では、そのブランチのまま行う）。古いコードで deploy すると、インフラが前の状態に戻る
   ```bash
   git switch main && git pull
   ```
3. パッケージを入れ、差分を見る
   ```bash
   cd infra && npm ci
   npx cdk diff -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
   ```
   何も変えていなければ、5つのスタックとも差分がない。覚えのない差分があれば、deploy しない。終わったら `cd ..` でルートに戻る

`cdk` のコマンドには、どのスタックを扱うときも `-c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"` を付ける。`$TAG` は今動いているイメージなので、イメージは変わらない。

## 1. デプロイと元に戻す手順

### 今動いている SHA を確認する
AppStack の出力 `ImageTag` が、今動いているイメージの SHA。
```bash
output App ImageTag
```
GitHub の Actions の「Deploy」のサマリーにも、デプロイ前と後の `ImageTag` が残る。

### 指定できる SHA を確認する
ECR にイメージがある main のコミットだけを指定できる（新しい順に 30 個まで残る）。両方のリポジトリにあるものを選ぶ。
```bash
for app in frontend backend; do
  echo "== $app"
  aws ecr describe-images --repository-name "sauna-biyori-dev-$app" --query 'reverse(sort_by(imageDetails,&imagePushedAt))[].[imageTags[0],imagePushedAt]' --output text
done
```

### デプロイする
1. PR を main にマージし、Actions の「Push images」の2つのジョブが成功するのを待つ
2. AppStack のコード（`infra/lib/app-stack.ts` など）も変えたときは、先に手元で差分を見る。**ワークフローの `cdk diff` は承認の後に出て、そのまま deploy に進むので、差分を見てから止めることはできない**
   ```bash
   cd infra && npm ci && npx cdk diff SaunaBiyori-dev-App --exclusively -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"; cd ..
   ```
3. GitHub の Actions →「Deploy」→「Run workflow」で、ブランチは **main** のまま、SHA（40桁）を入れて実行する
4. 実行の画面の「Review deployments」で、実行の名前に出ている SHA が正しいことを確認し、`dev` を承認する
5. 成功したら、サマリーで「デプロイ後の ImageTag」が指定した SHA になっていることを確認し、[7](#7-スマホの実機での確認) の確認をする

- 更新するのは AppStack だけ。サマリーに「AppStack 以外にも差分があります」と出たら、手元で差分を確認してから、そのスタックを deploy する（Network・Data・Auth・Ecr のうち差分のあるもの）
  ```bash
  cd infra
  npx cdk diff -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
  npx cdk deploy SaunaBiyori-dev-<名前> --exclusively -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
  cd ..
  ```
- 同時に実行されるのは1つだけ。承認待ちのままの実行が残っていると、次の実行は始まらない。使わない実行はキャンセルする
- 新しいタスクが healthy にならないときは、ECS が自動で前のバージョンに戻し、ワークフローは失敗する。サマリーの `ImageTag` で、戻ったことを確認する。原因は Spring のログ（[2](#2-コンテナとログの確認)）で見る
- **費用を下げるために止めている間（[4](#4-使わない期間に費用を下げる)）は実行しない**

### 元に戻す
「Deploy」を、**戻したい SHA** を指定して実行し、承認する。手順はデプロイと同じ。戻したい SHA は、直前の「Deploy」のサマリーの「デプロイ前の ImageTag」で分かる。

**戻るのはイメージ（画面と API のプログラム）だけ。** 次のものは戻らない。
- **DB のスキーマとデータ**
- AppStack などのインフラ。CDK のコードは、いつも最新の main のものが使われる。インフラも戻すときは、変更を取り消す PR をマージする

#### DB のマイグレーションとの関係（戻す前に必ず確認する）
新しいバージョンが起動したときに適用されたマイグレーションは、イメージを戻しても DB に残る。古いアプリが、新しいスキーマの DB で動くことになる。

1. 戻し先の SHA より後に追加されたマイグレーションを調べる。何も出なければ、DB の心配はない
   ```bash
   git fetch origin
   git diff --name-status <戻し先の SHA> "$TAG" -- backend/src/main/resources/db/migration
   ```
2. 出てきた SQL を読み、古いアプリが動くか確かめる

   | 変更 | 古いアプリで動くか |
   |---|---|
   | テーブル・インデックスの追加、NULL を許す列や既定値のある列の追加 | 動く |
   | 列・テーブルの削除や改名、型の変更 | **動かない**。起動時の確認（Hibernate の `ddl-auto: validate`）で、起動に失敗することが多い |
   | 既定値のない NOT NULL の列の追加、制約（CHECK・UNIQUE など）の追加 | 起動はするが、**保存でエラーになることがある** |

3. 動かない変更があれば、イメージを戻さない。直した新しいバージョンをデプロイする。適用済みの `V*.sql` を消したり編集したりしない

**Flyway は、「DB にあってアプリにないマイグレーション」があっても、今の設定では起動を止めない**（2026-12 に確認）。
- `application.yml`・`application-aws.yml` に `spring.flyway.ignore-migration-patterns` の設定はなく、既定値の `*:future` が使われる（Spring Boot 4.2.0、Flyway 12.11.0）。アプリが持つ最新より新しい番号のマイグレーションは、検証で無視される
- 同じバージョンの Flyway で、V2 まで適用した DB に V1 しか持たないアプリをつなぐ形を試し、`Schema "public" has a version (2) that is newer than the latest available migration (1) !` という警告だけで成功することを確かめた
- この設定を空にすると、`Detected applied migration not resolved locally` で起動に失敗し、元に戻せなくなる。変えない
- 止めないのは Flyway だけ。スキーマが合うかどうかは上の表で確認する

今後のマイグレーションは、1つ前のバージョンのアプリでも動く形にする（`.claude/rules/db-migration.md`）。列の追加を先にリリースし、使わなくなった列の削除は次のリリースで行う。

## 2. コンテナとログの確認

### ECS Exec でコンテナに入る
手元に [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html) が必要（`session-manager-plugin` を実行して、インストール済みと表示されればよい）。
nginx（中で使えるコマンドの例: `nginx -T`、`wget -qO- http://127.0.0.1/healthz`）:
```bash
TASK=$(aws ecs list-tasks --cluster "$CLUSTER" --service-name "$FRONTEND" --query 'taskArns[0]' --output text)
aws ecs execute-command --cluster "$CLUSTER" --task "$TASK" --container frontend --interactive --command /bin/sh
```
Spring（中で使えるコマンドの例: `env`、`tr '\0' ' ' < /proc/1/cmdline`）:
```bash
TASK=$(aws ecs list-tasks --cluster "$CLUSTER" --service-name "$SPRING" --query 'taskArns[0]' --output text)
aws ecs execute-command --cluster "$CLUSTER" --task "$TASK" --container spring --interactive --command /bin/sh
```
- 終わったら `exit`。中で変えたファイルは、タスクが入れ替わると消える。設定の変更には使わない
- DB のパスワードは環境変数にはない（Spring が Secrets Manager から直接読む）
- `TargetNotConnectedException` が出たら、タスクが起動した直後でないか、`enableExecuteCommand` が `True` か確認する
  ```bash
  aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" --query 'tasks[0].{Exec:enableExecuteCommand,Agent:containers[0].managedAgents[0].lastStatus}'
  ```

### CloudWatch Logs でログを見る
保存期間は1か月。ロググループの名前は自動で付くので、スタックから調べる。最初に次の関数を作り、その下から見たいものを実行する（上から Spring（Ctrl+C で終わる）、Spring のエラーだけ、nginx、RDS）。
```bash
log_group() { aws cloudformation describe-stack-resources --stack-name SaunaBiyori-dev-App --query "StackResources[?ResourceType=='AWS::Logs::LogGroup' && starts_with(LogicalResourceId,'$1')].PhysicalResourceId" --output text; }
```
```bash
aws logs tail "$(log_group SpringLogGroup)" --since 1h --follow
```
```bash
aws logs tail "$(log_group SpringLogGroup)" --since 1d --filter-pattern ERROR
```
```bash
aws logs tail "$(log_group FrontendLogGroup)" --since 1h
```
```bash
aws logs tail "/aws/rds/instance/$DB/postgresql" --since 1h
```

### サービスの状態を見る
タスクが起動しないときは、`Events` に理由が出る。
```bash
aws ecs describe-services --cluster "$CLUSTER" --services "$FRONTEND" "$SPRING" --query 'services[].{Name:serviceName,Desired:desiredCount,Running:runningCount,Rollout:deployments[0].rolloutState,Events:events[:3].message}'
```

## 3. DB のパスワードのローテーション
7日ごとに自動で行われる。Spring は新しいパスワードを自分で取り直すので、再起動はいらない（decisions #78）。

### 手動で実行する
RDS が `available` のときに実行する。
```bash
aws rds modify-db-instance --db-instance-identifier "$DB" --rotate-master-user-password --apply-immediately --query 'DBInstance.MasterUserSecret.SecretStatus' --output text
```

### 結果を確認する
1. 状態が `active` に戻り、`Last` が今の時刻になっている（パスワードは表示しない）
   ```bash
   SECRET=$(aws rds describe-db-instances --db-instance-identifier "$DB" --query 'DBInstances[0].MasterUserSecret.SecretArn' --output text)
   aws rds describe-db-instances --db-instance-identifier "$DB" --query 'DBInstances[0].{DB:DBInstanceStatus,Secret:MasterUserSecret.SecretStatus}'
   aws secretsmanager describe-secret --secret-id "$SECRET" --query '{Enabled:RotationEnabled,Last:LastRotatedDate,Next:NextRotationDate}'
   ```
2. 40分ほどおいて（DB の接続は最長30分で作り直される）、アプリの一覧が開き、`Running` が 2 のまま

### うまくいかないとき
| 状態 | 意味・すること |
|---|---|
| `rotating` のまま | 実行中。数分待って、もう一度見る |
| `impaired` | 今のパスワードは使えるが、ローテーションができない状態。RDS がシークレットや KMS キーを使えなくなっていないか（権限の変更、キーの無効化）を直し、もう一度手動で実行する。直しただけでは、次のローテーションまで `impaired` のまま |
| `active` なのに API がエラーになる | Spring のログで `password authentication failed` を探す。ローテーションの直後の1分ほどは起こりうる。続くときは、下のコマンドで Spring のタスクを入れ替える |

RDS の記録（直近24時間）:
```bash
aws rds describe-events --source-type db-instance --source-identifier "$DB" --duration 1440 --query 'Events[].[Date,Message]' --output table
```
Spring のタスクの入れ替え（イメージは変わらない。止まらずに入れ替わる）:
```bash
aws ecs update-service --cluster "$CLUSTER" --service "$SPRING" --force-new-deployment --query 'service.deployments[0].rolloutState' --output text
```

## 4. 使わない期間に費用を下げる
CDK の外でリソースの状態を変えてよいのは、この節の操作だけ。

### 止める
1. ECS の希望タスク数を 0 にする（画面は 503 になる）
   ```bash
   for s in "$FRONTEND" "$SPRING"; do aws ecs update-service --cluster "$CLUSTER" --service "$s" --desired-count 0 --query 'service.[serviceName,desiredCount]' --output text; done
   ```
2. RDS を停止する。マルチAZ なので時間がかかることがある
   ```bash
   aws rds stop-db-instance --db-instance-identifier "$DB" --query 'DBInstance.DBInstanceStatus' --output text
   ```

**RDS は、停止してから7日たつと自動で起動し、課金が再開する。** 止め続けるときは、7日ごとに手順2をやり直す（カレンダーに予定を入れておく）。

### 再開する
1. RDS を起動し、`available` になるまで待つ
   ```bash
   aws rds start-db-instance --db-instance-identifier "$DB" --query 'DBInstance.DBInstanceStatus' --output text
   aws rds wait db-instance-available --db-instance-identifier "$DB"
   ```
2. ECS の希望タスク数を **2** に戻す。先に ECS を戻すと、Spring が DB につながらず起動に失敗する
   ```bash
   for s in "$FRONTEND" "$SPRING"; do aws ecs update-service --cluster "$CLUSTER" --service "$s" --desired-count 2 --query 'service.[serviceName,desiredCount]' --output text; done
   aws ecs wait services-stable --cluster "$CLUSTER" --services "$FRONTEND" "$SPRING"
   ```
3. ローテーションの状態が `active` であることを確認する（[3](#3-db-のパスワードのローテーション)。停止中に予定日が来たときの動きは未確認）

止めている間に「Deploy」や AppStack の `cdk deploy` を実行しない。希望タスク数が 2 に戻ることがあり、DB がないため失敗する。

### それでも残る費用
| 項目 | 月額 | 止める方法 |
|---|---|---|
| NAT Gateway（IPv4 を含む） | 約 $49 | 停止できない。削除するしかない |
| ALB（IPv4 2つを含む） | 約 $25 | 停止できない。削除するしかない |
| WAF | $9 | 同上 |
| RDS のストレージ | 約 $6 | 停止中もかかる。自動バックアップの保存も同じ |
| シークレット・ホストゾーンなど | 約 $1 | — |
| **合計** | **約 $90**（1日約 $3） | 動かしているときの約 $193 から、Fargate と RDS の約 $104 が減る |

長く使わないときは、AppStack だけを削除すると、ALB と WAF の約 $34 も止まり、約 $56 になる（データは AppStack にはない。ログは消える）。再開は [0](#0-準備ターミナルを開くたびに実行する) の `TAG` に使う SHA を自分で入れて `cdk deploy` する。証明書と DNS レコードも作り直される。
最初に表示される SHA は、再開するときに使うので控えておく。
```bash
echo "$TAG"
cd infra && npx cdk destroy SaunaBiyori-dev-App --exclusively -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"; cd ..
```

## 5. 公開を終えるときの片付け
**データと写真は元に戻せない。** 必要なら、手順3で最終スナップショットを残し、先に写真をダウンロードする（`aws s3 sync "s3://$BUCKET" <保存先>`）。
RDS・写真バケット・Cognito のユーザープール・DB サブネットグループは RETAIN なので、スタックを消しても残る。手動で消すまで、RDS などの課金は続く。
スタック間の参照は weak なので、使われているスタックを先に消しても止めてもらえない（docs/architecture.md「IaC・デプロイ」）。必ず下の順番で行う。

[0](#0-準備ターミナルを開くたびに実行する) を実行し、**最後まで同じターミナルで続ける**（スタックを消すと、`$DB` や `$BUCKET` を調べ直せない）。
```bash
SUBNET_GROUP=$(aws rds describe-db-instances --db-instance-identifier "$DB" --query 'DBInstances[0].DBSubnetGroup.DBSubnetGroupName' --output text)
USER_POOL=$(output Auth UserPoolId)
echo "$TAG / $ZONE / $DB / $BUCKET / $SUBNET_GROUP / $USER_POOL"
```
表示された値に、空のものがないか確認し、控えておく。

1. GitHub の Actions で、「Deploy」と「Push images」を無効にする（右上の「…」→ Disable workflow）
2. **AppStack** を消す。公開が止まる
   ```bash
   cd infra
   npx cdk destroy SaunaBiyori-dev-App --exclusively -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
   ```
3. **RDS** の削除保護を外して削除する。RDS が残っていると、セキュリティグループとサブネットが使用中になり、Data と Network を消せない。停止中は変更できないので、先に起動する（[4](#4-使わない期間に費用を下げる)）
   ```bash
   aws rds modify-db-instance --db-instance-identifier "$DB" --no-deletion-protection --apply-immediately --query 'DBInstance.DeletionProtection'
   ```
   次のどちらか1つを実行する。データを残さないとき:
   ```bash
   aws rds delete-db-instance --db-instance-identifier "$DB" --skip-final-snapshot --delete-automated-backups --query 'DBInstance.DBInstanceStatus'
   ```
   最終スナップショットを残すとき（保存の費用がかかる）:
   ```bash
   aws rds delete-db-instance --db-instance-identifier "$DB" --final-db-snapshot-identifier sauna-biyori-final --delete-automated-backups --query 'DBInstance.DBInstanceStatus'
   ```
   削除が終わるまで待つ。
   ```bash
   aws rds wait db-instance-deleted --db-instance-identifier "$DB"
   ```
   DB のシークレットは、RDS と一緒に削除される
4. **DataStack** を消し、残ったものを手動で消す
   ```bash
   npx cdk destroy SaunaBiyori-dev-Data --exclusively -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
   ```
   ```bash
   aws rds delete-db-subnet-group --db-subnet-group-name "$SUBNET_GROUP"
   aws logs delete-log-group --log-group-name "/aws/rds/instance/$DB/postgresql"
   ```
   写真とプロフィール画像がすべて消える。先に件数と容量を確認してから、削除する。
   ```bash
   aws s3 ls "s3://$BUCKET" --recursive --summarize | tail -2
   ```
   ```bash
   aws s3 rb "s3://$BUCKET" --force
   ```
5. **NetworkStack** を消す。NAT Gateway の課金が止まる
   ```bash
   npx cdk destroy SaunaBiyori-dev-Network --exclusively -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
   ```
6. **EcrStack** を消す。イメージ、GitHub の OIDC プロバイダー、push 用とデプロイ用のロールも一緒に消える
   ```bash
   npx cdk destroy SaunaBiyori-dev-Ecr --exclusively -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
   ```
   GitHub の Environments の `dev` と、Secrets の `AWS_ACCOUNT_ID`・`AWS_ECR_PUSH_ROLE_ARN` も削除する
7. **AuthStack**（Cognito）は、急いで消さなくてよい。**ローカルの開発環境も同じユーザープールを使っている**ので、消すとローカルでもログインできなくなり、登録済みのユーザーもすべて消える。リポジトリも使わなくなったら消す
   ```bash
   npx cdk destroy SaunaBiyori-dev-Auth --exclusively -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
   aws cognito-idp delete-user-pool --user-pool-id "$USER_POOL"
   ```
8. 消し残しを確認する。Lambda のロググループは、CDK が内部で使ったもの。出てきたら `aws logs delete-log-group` で消す
   ```bash
   aws cloudformation list-stacks --query "StackSummaries[?starts_with(StackName,'SaunaBiyori-') && StackStatus!='DELETE_COMPLETE'].[StackName,StackStatus]" --output table
   aws logs describe-log-groups --query "logGroups[?contains(logGroupName,'SaunaBiyori') || contains(logGroupName,'saunabiyori')].logGroupName" --output text
   aws ec2 describe-nat-gateways --filter Name=state,Values=available --query 'NatGateways[].NatGatewayId' --output text
   aws rds describe-db-snapshots --snapshot-type manual --query 'DBSnapshots[].DBSnapshotIdentifier' --output text
   ```
   数日後に、AWS の Billing で課金が止まっていることも確認する。AWS Budgets の予算アラートは、それまで残す

CDK の bootstrap のスタック（`CDKToolkit`）は、同じアカウントのほかの CDK プロジェクトでも使う。費用はほとんどかからないので、AWS アカウントで CDK を使わなくなるまで残す。

### ホストゾーンとドメイン（別に判断する）
上の片付けとは切り離して決める。残しておけば、同じドメインで公開し直せる。

- **Route 53 のホストゾーン**: 月 $0.50。消すとネームサーバーが変わり、公開し直すときにお名前.com の設定もやり直しになる（decisions #68）
- **お名前.com のドメイン**: 更新の費用が年1回かかる。やめるときは、期限の16日前までに自動更新を解除する（[6](#6-ドメインの確認お名前com)）。手放したドメインは、他人が取得できる

ドメインを持ったままホストゾーンだけを消すときは、**先に**お名前.com のネームサーバーを初期値に戻す。存在しないホストゾーンを指したままにすると、他人にドメインを使われるおそれがある。ホストゾーンは、NS と SOA 以外のレコード（証明書の検証用の CNAME が残っていることがある）をコンソールで消してから削除する。

## 6. ドメインの確認（お名前.com）
年に1〜2回と、支払いのカードを変えたときに確認する。画面の名前は変わることがある。

1. **自動更新**: [お名前.com Navi](https://navi.onamae.com/) にログイン →「ドメイン」→「利用ドメイン一覧」→ sauna-biyori.com の「ドメイン詳細」で、「自動更新」が有効なことと、更新期限を確認する。自動更新は期限の15日前に行われる。支払い方法のカードの期限が切れていないことも見る
2. **ネームサーバー**: 同じ「ドメイン詳細」のネームサーバーの4つが、Route 53 のものと同じことを確認する
   ```bash
   aws route53 get-hosted-zone --id "$ZONE" --query 'DelegationSet.NameServers' --output text | tr '\t' '\n' | sort
   echo ---
   dig +short NS sauna-biyori.com | sed 's/\.$//' | sort
   ```
   上下の4つが同じならよい。違うと、画面が開かなくなり、証明書の自動更新も失敗する
3. **証明書**: 期限が先の日付になっている（ACM が自動で更新する）
   ```bash
   echo | openssl s_client -connect sauna-biyori.com:443 -servername sauna-biyori.com 2>/dev/null | openssl x509 -noout -enddate
   ```
4. **お名前.com からのメール**: 登録者のメールアドレスの確認（有効性認証）のメールが来たら、期限までに対応する。放置すると、ドメインが止められることがある

## 7. スマホの実機での確認
デプロイと、元に戻した後に行う。Wi-Fi を切り、モバイル回線で開く。

- [ ] https://sauna-biyori.com が開き、鍵のマークが出る（証明書の警告が出ない）
- [ ] `http://sauna-biyori.com` を開くと、https に切り替わる
- [ ] ログインできる
- [ ] 新規登録 → 確認コードのメールが届く → 登録できる（認証まわりを変えたとき）
- [ ] 一覧に記録と写真が出る。スクロールしても崩れない
- [ ] その場で撮った写真をつけて、記録を作成できる
- [ ] 記録の閲覧・編集・削除ができる
- [ ] 記録の画面で再読み込みしても、同じ画面が出る（404 にならない）
- [ ] マイページで、プロフィール画像を変えられる
- [ ] 入力欄を押したとき、キーボードで入力欄やボタンが隠れたままにならない
- [ ] ログアウトすると、記録の画面が見られなくなる

## 8. 月額の費用の目安
東京リージョン、730時間、税別。単価は AWS の公式の価格表（2026-12 時点）。

| スタック | 項目 | 計算 | 月額 |
|---|---|---|---|
| 5-3 | NAT Gateway 1台 | $0.062/時 | 約 $45 |
| 5-3 | NAT Gateway のパブリック IPv4 | $0.005/時 | 約 $4 |
| 5-3 | RDS db.t4g.micro（マルチAZ） | $0.05/時 | 約 $37 |
| 5-3 | RDS のストレージ（gp3 20GB、マルチAZ） | $0.276/GB | 約 $6 |
| 5-5 | Fargate 4タスク（nginx 2・Spring 2） | $0.05056/vCPU 時、$0.00553/GB 時 | 約 $67 |
| 5-5 | ALB | $0.0243/時 | 約 $18 |
| 5-5 | ALB のパブリック IPv4 2つ | $0.005/時 × 2 | 約 $7 |
| 5-5 | WAF（Web ACL と4ルール） | $5 ＋ $1 × 4 | $9 |
| | **合計** | | **約 $193**（1日約 $6） |

- 5-3 だけで約 $91、5-5 で約 $102
- ほかに、使った分だけかかるもの: ALB の LCU（$0.008/時・LCU）、NAT のデータ処理（$0.062/GB）、インターネットへの転送、CloudWatch Logs、S3、ECR、WAF のリクエスト。Secrets Manager とホストゾーンは合わせて $1 ほど
- ECR は $0.10/GB・月。イメージを 30 個まで残すので、`aws ecr describe-images` の `imageSizeInBytes` でときどき確認する
- 実際の額は AWS の Billing（Cost Explorer）で見る。タグ `Project=saunaBiyori` で絞るには、Billing でコスト配分タグを有効にしておく
