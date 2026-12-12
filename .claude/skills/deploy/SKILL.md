---
name: deploy
description: dev環境へのデプロイ前の確認と、デプロイ手順の案内。
disable-model-invocation: true
---

1. `git status` が clean で、main ブランチであることを確認する。違えば止めて質問する
2. ルートの確認コマンド（frontend と backend のテスト）をすべて実行し、失敗があれば止める
3. `cd infra && npx cdk diff -c env=dev` を実行し、変更点を要約する
   - RDS・Cognito・S3バケットの「置き換え（replace）」や「削除」が含まれていたら、太字で警告して止める
4. `docker compose --profile prod-like up --build` で nginx + Spring のイメージが起動し、`/healthz` と `/actuator/health` が 200 を返すことを確認する
5. デプロイ自体は GitHub Actions（main へのマージ）で行う。手元で `cdk deploy` や `docker push` は実行しない
6. デプロイ後に確認すること（ECS の2サービスが 1a・1c で RUNNING か、ターゲットグループが healthy か、トークンなしの /api が 401 になるか、ログイン・写真アップロードができるか）を箇条書きで示す
