---
name: deploy
description: AWS（dev 環境）へのデプロイ前の確認と、デプロイ手順の案内。
disable-model-invocation: true
---

1. `git status` が clean であることを確認する。AWS の環境は dev の1つだけ（docs/decisions.md #66）。main へのマージで ECR にイメージが push されるので、マージ前の確認は feature ブランチで、デプロイ前の確認は main で行う。どちらでもなければ止めて質問する
2. ルートの確認コマンド（frontend と backend のテスト）をすべて実行し、失敗があれば止める
3. `cd infra && npx cdk diff -c env=dev -c imageTag=<SHA> -c hostedZoneId=<ID>` を実行し、変更点を要約する
   - RDS・Cognito・S3バケットの「置き換え（replace）」や「削除」が含まれていたら、太字で警告して止める
4. `docker compose --profile prod-like up -d --build` で nginx + Spring の prod イメージを起動し、200 が返ることを確認する
   - 画面と `/healthz`: `curl -s -o /dev/null -w '%{http_code}' http://localhost:8081/healthz`（alb 経由で frontend-prod に届く）
   - `/actuator/health`: `docker compose exec -T alb wget -qO- http://backend-prod:8080/actuator/health`（alb は `/api/*` しか Spring に振り分けないため、コンテナ間で確認する）
5. main へのマージで、GitHub Actions がイメージを作成して ECR に push する（タグはコミットの SHA）。ECS の更新は、GitHub Actions の「Deploy」（`.github/workflows/deploy.yml`）を main で手動で実行し、Environments（`dev`）の承認を経て行う（手順は docs/operations.md。AppStack 以外のスタックに差分があれば、人間が手元で先に deploy する）。元に戻すときは、先に DB のマイグレーションを確認する。実行は人間が行い、手元で `cdk deploy` や `docker push` は実行しない
6. デプロイ後に確認すること（ECS の2サービスが 1a・1c で RUNNING か、ターゲットグループが healthy か、トークンなしの /api が 401 になるか、ログイン・写真アップロードができるか）を箇条書きで示す
