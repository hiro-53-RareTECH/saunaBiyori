---
name: deploy
description: dev環境へのデプロイ前の確認と、デプロイ手順の案内。
disable-model-invocation: true
---

1. `git status` が clean であることを確認する。dev へは main へのマージで自動でデプロイされるので、dev 向けの確認はマージ前の feature ブランチで、本番向けの確認は main で行う。どちらでもなければ止めて質問する
2. ルートの確認コマンド（frontend と backend のテスト）をすべて実行し、失敗があれば止める
3. `cd infra && npx cdk diff -c env=dev` を実行し、変更点を要約する
   - RDS・Cognito・S3バケットの「置き換え（replace）」や「削除」が含まれていたら、太字で警告して止める
4. `docker compose --profile prod-like up -d --build` で nginx + Spring の prod イメージを起動し、200 が返ることを確認する
   - 画面と `/healthz`: `curl -s -o /dev/null -w '%{http_code}' http://localhost:8081/healthz`（alb 経由で frontend-prod に届く）
   - `/actuator/health`: `docker compose exec -T alb wget -qO- http://backend-prod:8080/actuator/health`（alb は `/api/*` しか Spring に振り分けないため、コンテナ間で確認する）
5. main へのマージで、CI がイメージを作成して ECR に push し、dev 環境にデプロイする。本番デプロイは GitHub Actions のデプロイ用ワークフローを手動で実行する（GitHub Environments の承認あり）。実行は人間が行い、手元で `cdk deploy` や `docker push` は実行しない
6. デプロイ後に確認すること（ECS の2サービスが 1a・1c で RUNNING か、ターゲットグループが healthy か、トークンなしの /api が 401 になるか、ログイン・写真アップロードができるか）を箇条書きで示す
