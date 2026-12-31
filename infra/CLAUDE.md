# infra（AWS CDK / TypeScript）

構成と理由は docs/architecture.md、図は docs/aws/aws-architecture.drawio。この2つと食い違う変更をしない。
CDK（TypeScript）のプロジェクト。スタックは `AuthStack`（roadmap 1章）、`NetworkStack`・`DataStack`（5-3）、`EcrStack`（5-4）、`AppStack`（5-5）。infra だけはホストの Node（22 以上）で実行する（コンテナにしない）。

- `bin/infra.ts` エントリ。`-c env=dev` を `lib/config.ts` の `resolveEnvName` で検証し、未指定ならエラーで止める。スタック名は `SaunaBiyori-<env>-<名前>`、リージョンは ap-northeast-1
- `lib/*-stack.ts` スタック、`test/*.test.ts` テスト（jest + ts-jest。型チェックは `npm run build`）
- アプリは `tsx` で実行する（ts-node は TypeScript 6 の非推奨オプションでエラーになるため）

## スタック
- `NetworkStack` VPC、NAT Gateway、S3ゲートウェイ型エンドポイント、VPC Flow Logs、Spring の SG（RDS の SG が参照するためここで作る。8080 の許可は AppStack で足す）。AZ は `lib/config.ts` に固定し、`availabilityZones` を上書きして lookup を防ぐ
- `AuthStack` Cognito ユーザープール、アプリクライアント（クライアントシークレットなし、SRP のみ、OAuth なし）。出力 `UserPoolId`・`UserPoolClientId` を `.env` に記入する。メールアドレス変更は確認まで元のアドレスを保つ（`keepOriginal`。マイページが前提にしている。docs/decisions.md #63）
- `DataStack` RDS for PostgreSQL、Secrets Manager（RDS が管理するシークレット、自動ローテーション。docs/decisions.md #75）、写真用S3バケット（プロフィール画像も同じバケットの `users/{id}/profile/`）
- `EcrStack` ECR のリポジトリ（frontend・backend）、GitHub Actions 用の OIDC プロバイダーとロール。ECR は RETAIN にしない（`removalPolicy: DESTROY` と `emptyOnDelete: true` で、スタックの削除と一緒にイメージごと消す。イメージは CI で作り直せる。docs/decisions.md #73）。push 時にスキャン、タグは上書き禁止、新しい順に 30 個だけ残す（#77・#80）。リポジトリ名は `.github/workflows/push-image.yml` でも使うので、変えるときは両方を直す
  - push 用ロール: main ブランチのワークフローからだけ引き受けられ、ECR への push だけ許可。信頼ポリシーの `sub` は数値 ID の入った形式（`lib/config.ts` の `GITHUB_MAIN_SUBJECT`。docs/decisions.md #77）
  - デプロイ用ロール: Environment `dev` のジョブからだけ引き受けられ、CDK の bootstrap のロール（`cdk-hnb659fds-*`）の引き受けだけ許可。CloudFormation や ECS の権限を直接付けない（docs/decisions.md #80）。使うのは `.github/workflows/deploy.yml`
- `AppStack` ECSクラスター、サービス2つ（nginx・Spring、希望タスク数 2）、ALB、ACM（DNS 検証）、WAF、Route 53 の Alias レコード（A だけ。sauna-biyori.com そのものに付けるため CNAME は使えない）。イメージのタグは `-c imageTag` で受け取り、デプロイもこのスタックの `cdk deploy` で行う（docs/decisions.md #79）。Cognito の ID は AuthStack が書いた SSM パラメータから読む
- スタック間の参照は weak（`Fn::GetStackOutput`）。Export と違い、使われている Output の変更・削除が止められない（docs/architecture.md「IaC・デプロイ」）

環境は `dev` の1つだけ（docs/decisions.md #66）。`-c env=dev` は誤操作を防ぐため必須のまま残す。

## リポジトリに書かない値（Public リポジトリ。docs/decisions.md #70）
- AWS のアカウント ID・Route 53 のホストゾーン ID・Cognito の ID はコードや `cdk.json` に書かない。`cdk -c`（例: `-c hostedZoneId=...`）か環境変数で渡す。テストではダミーの値を使う
- `fromLookup` 系（`HostedZone.fromLookup`、`Vpc.fromLookup` など）は使わない。結果がアカウント ID ごと `cdk.context.json` に保存されるため（このファイルは .gitignore 済み）
- ホストゾーンは `HostedZone.fromHostedZoneAttributes`（ホストゾーン ID とドメイン名 `sauna-biyori.com`）で参照する

## 決まりごと
- AWSリソースは必ずCDKで作る。コンソールで手作業の変更をしない。例外は次の3つだけ
  - Route 53 のホストゾーン（作り直すとネームサーバーが変わり、お名前.com の設定をやり直すことになるため。CDK では作らず ID で参照する。docs/decisions.md #68）
  - AWS Budgets の予算アラート（開発者がコンソールで設定する。5-3 の `cdk deploy` の前提条件）
  - 使わない期間に ECS の希望タスク数を 0 にし、RDS を停止する操作（docs/operations.md）
- `cdk deploy` と `cdk destroy` は自分で実行しない。`cdk diff` の結果を見せ、実行は人間かCIが行う
- RDS・Cognitoユーザープール・写真用S3バケットには `removalPolicy: RETAIN`（作り直すとデータや Cognito の sub が消える）
- NAT Gateway は 1a に1台だけ（`natGateways: 1`）。AZ ごとに増やさない（docs/decisions.md #16）
- ECSタスクはプライベートサブネットに置き、パブリックIPを割り当てない
- セキュリティグループは docs/architecture.md の表どおり。送信元は CIDR ではなく SG で指定する
- ALB の `/api/*` ルールは JWT 検証アクション（Cognito の JWKS、`iss`、`token_use=access`、`client_id`）→ Spring へ転送。CDK の L2 が未対応なら L1（`CfnListenerRule`）で書く
- 機密情報は `environment` に平文で書かない。DB の認証情報はタスク定義の `secrets` でも渡さず、Spring が Secrets Manager から直接読む（起動時の値のままになり、ローテーション後に接続できなくなるため）。タスクには `SPRING_PROFILES_ACTIVE=aws`・`DB_HOST`・`DB_SECRET_ARN` を渡す（docs/decisions.md #78）
- タスクロールは最小権限（docs/architecture.md「IAM の権限」）: 写真バケットの `users/*` への Get/Put/Delete、写真バケットの ARN だけへの `s3:ListBucket`、ECS Exec 用の ssmmessages、Spring は RDS のシークレットの読み取り（そのシークレットだけ）。実行ロールは ECR の pull とログ出力だけ
- CloudWatch Logs のロググループは保存期間を必ず指定する（既定は無期限。1か月にする）
- 写真バケットは Block Public Access、CORS の許可オリジンはアプリのドメインだけ（GET・PUT）
- CloudFormation に渡る文字列（Output・パラメータ・リソースの description など）は英語（ASCII）で書く。日本語は「?」に化けて保存され、`cdk diff` に差分が出続ける。コードのコメントは日本語でよい
- ECS サービスはデプロイのサーキットブレーカー（ロールバックあり）と ECS Exec を有効にする

## コマンド（infra/ で実行）
- 実行前の準備（`AWS_PROFILE`、`imageTag` と `hostedZoneId` の値の取得）: docs/operations.md「準備」
- 初回・package.json が変わったら: `npm ci`
- 型チェック: `npm run build`
- 差分確認: `npx cdk diff -c env=dev -c imageTag=<SHA> -c hostedZoneId=<ID>` / テンプレート生成: `npx cdk synth`（`-c` は同じ）
- `-c` の3つは、ほかのスタックだけを扱うときも必要（ないとエラーで止まる）。`imageTag` は使うイメージの SHA（40桁）。**イメージを変えないときは、今動いているタグを渡す**（AppStack の出力 `ImageTag`。古いタグを渡すと、そのイメージに戻る）。Claude が synth・diff するときの `hostedZoneId` はダミー（`Z00000000000000000000`）でよい
- テスト: `npm test`（Fine-grained assertions：パブリックIPなし、RETAIN、SGのルールなどを確認）
