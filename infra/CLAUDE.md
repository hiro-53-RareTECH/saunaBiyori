# infra（AWS CDK / TypeScript）

構成と理由は docs/architecture.md、図は docs/aws/aws-architecture.drawio。この2つと食い違う変更をしない。

## スタック
- `NetworkStack` VPC（10.0.0.0/16、AZ 1a・1c、public / private-app / private-db の6サブネット）、NAT Gateway（1aに1台）、S3ゲートウェイ型エンドポイント、VPC Flow Logs
- `AuthStack` Cognito ユーザープール、アプリクライアント（クライアントシークレットなし）
- `DataStack` RDS for PostgreSQL（マルチAZ）、Secrets Manager（自動ローテーション）、写真用S3バケット
- `AppStack` ECR（frontend・backend）、ECSクラスター、サービス2つ（nginx・Spring）、ALB（リスナールール・JWT検証）、ACM、WAF、Route 53 レコード

環境は `dev` と `prod`。`-c env=dev` で切り替える。

## 決まりごと
- AWSリソースは必ずCDKで作る。コンソールで手作業の変更をしない
- `cdk deploy` と `cdk destroy` は自分で実行しない。`cdk diff` の結果を見せ、実行は人間かCIが行う
- RDS・Cognitoユーザープール・写真用S3バケットには `removalPolicy: RETAIN`（作り直すとデータや Cognito の sub が消える）
- NAT Gateway は 1a に1台だけ（`natGateways: 1`）。1a・1c 両方の private-app サブネットから参照させる
- ECSタスクはプライベートサブネットに置き、パブリックIPを割り当てない
- セキュリティグループは docs/architecture.md の表どおり。送信元は CIDR ではなく SG で指定する
- ALB の `/api/*` ルールは JWT 検証アクション（Cognito の JWKS、`iss`、`token_use=access`、`client_id`）→ Spring へ転送。CDK の L2 が未対応なら L1（`CfnListenerRule`）で書く
- 機密情報はタスク定義の `secrets` で Secrets Manager から渡す。`environment` に平文で書かない
- タスクロールは最小権限: 写真バケットの `users/*` への Get/Put/Delete、ECS Exec 用の ssmmessages。実行ロールは ECR の pull、ログ出力、該当シークレットの取得だけ
- 写真バケットは Block Public Access、CORS の許可オリジンはアプリのドメインだけ（GET・PUT）
- ECS サービスはデプロイのサーキットブレーカー（ロールバックあり）を有効にし、ECS Exec を有効にする

## コマンド
- 差分確認: `npx cdk diff -c env=dev`
- テンプレート生成: `npx cdk synth -c env=dev`
- テスト: `npm test`（Fine-grained assertions：パブリックIPなし、RETAIN、SGのルールなどを確認）
