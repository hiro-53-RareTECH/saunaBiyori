# infra（AWS CDK / TypeScript）

構成と理由は docs/architecture.md、図は docs/aws/aws-architecture.drawio。この2つと食い違う変更をしない。
CDK（TypeScript）のプロジェクト。今あるのは `AuthStack` だけ（roadmap 1章）。ほかのスタックは roadmap 5章で作る。infra だけはホストの Node（22 以上）で実行する（コンテナにしない）。

- `bin/infra.ts` エントリ。`-c env=dev|prod` を `lib/config.ts` の `resolveEnvName` で検証し、未指定ならエラーで止める。スタック名は `SaunaBiyori-<env>-<名前>`、リージョンは ap-northeast-1
- `lib/*-stack.ts` スタック、`test/*.test.ts` テスト（jest + ts-jest。型チェックは `npm run build`）
- アプリは `tsx` で実行する（ts-node は TypeScript 6 の非推奨オプションでエラーになるため）

## スタック
- `NetworkStack` VPC、NAT Gateway、S3ゲートウェイ型エンドポイント、VPC Flow Logs
- `AuthStack` Cognito ユーザープール、アプリクライアント（クライアントシークレットなし、SRP のみ、OAuth なし）。出力 `UserPoolId`・`UserPoolClientId` を `.env` に記入する。メールアドレス変更は確認まで元のアドレスを保つ（`keepOriginal`。マイページが前提にしている。docs/decisions.md #63）
- `DataStack` RDS for PostgreSQL、Secrets Manager（自動ローテーション）、写真用S3バケット（プロフィール画像も同じバケットの `users/{id}/profile/`）
- `AppStack` ECR、ECSクラスター、サービス2つ（nginx・Spring）、ALB、ACM、WAF、Route 53 レコード

環境は `dev` と `prod`。`-c env=dev` で切り替える。

## 決まりごと
- AWSリソースは必ずCDKで作る。コンソールで手作業の変更をしない
- `cdk deploy` と `cdk destroy` は自分で実行しない。`cdk diff` の結果を見せ、実行は人間かCIが行う
- RDS・Cognitoユーザープール・写真用S3バケットには `removalPolicy: RETAIN`（作り直すとデータや Cognito の sub が消える）
- NAT Gateway は 1a に1台だけ（`natGateways: 1`）。AZ ごとに増やさない（docs/decisions.md #16）
- ECSタスクはプライベートサブネットに置き、パブリックIPを割り当てない
- セキュリティグループは docs/architecture.md の表どおり。送信元は CIDR ではなく SG で指定する
- ALB の `/api/*` ルールは JWT 検証アクション（Cognito の JWKS、`iss`、`token_use=access`、`client_id`）→ Spring へ転送。CDK の L2 が未対応なら L1（`CfnListenerRule`）で書く
- 機密情報はタスク定義の `secrets` で Secrets Manager から渡す。`environment` に平文で書かない
- タスクロールは最小権限: 写真バケットの `users/*` への Get/Put/Delete、ECS Exec 用の ssmmessages。実行ロールは ECR の pull、ログ出力、該当シークレットの取得だけ
- 写真バケットは Block Public Access、CORS の許可オリジンはアプリのドメインだけ（GET・PUT）
- CloudFormation に渡る文字列（Output・パラメータ・リソースの description など）は英語（ASCII）で書く。日本語は「?」に化けて保存され、`cdk diff` に差分が出続ける。コードのコメントは日本語でよい
- ECS サービスはデプロイのサーキットブレーカー（ロールバックあり）と ECS Exec を有効にする

## コマンド（infra/ で実行）
- 初回・package.json が変わったら: `npm ci`
- 型チェック: `npm run build`
- 差分確認: `npx cdk diff -c env=dev` / テンプレート生成: `npx cdk synth -c env=dev`
- テスト: `npm test`（Fine-grained assertions：パブリックIPなし、RETAIN、SGのルールなどを確認）
