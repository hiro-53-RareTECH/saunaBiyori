# Git戦略

本アプリは小規模かつ個人での開発となるため、Git戦略は、シンプルなブランチ管理ができ、継続的な開発・デプロイに向いている「**GitHub Flow**」とする。

| ブランチ | 役割 |
| --- | --- |
| main | 常にリリースできる状態 |
| feature | 新機能の開発 |

1. mainからfeatureブランチを作成
2. featureブランチで機能を開発
3. GitHubにpush
4. Pull Requestを作成
5. コードレビュー・テスト
6. mainにマージ
7. 必要なときにデプロイ用ワークフローを手動で実行し、承認して AWS（dev）にデプロイ

**developやreleaseなどの中間ブランチを基本的に作らない**

## 運用ルール

### ブランチ
- 名前は `feature/<内容>`（英小文字とハイフン）。例: `feature/auth-signup`、`feature/record-list`、`feature/fix-photo-upload`
- 作る直前に main を最新にする（`git switch main && git pull`）
- 1つのブランチ = docs/roadmap.md のチェック項目1つ程度。長く育てない（目安: 数日以内にマージ）
- main に直接コミット・push しない
- クラウドセッション（Claude Code on the web）では、ブランチ名が既定で `claude/...` になる。`feature/...` を使うときは、セッションで明示的に許可する

### コミット
- 日本語で、1行目に要約（例: `サウナ記録一覧APIを追加`）。必要なら2行目を空けて理由を書く
- 動く単位で小さくコミットする。テストが通らない状態をpushしない
- `.env` や秘密情報をコミットしない（.gitignore 済み）

### Pull Request
- タイトルはブランチの内容を日本語で。本文は `.github/pull_request_template.md` に沿って書く
- CI（GitHub Actions、`.github/workflows/ci.yml`）で、frontend の lint・型チェック・テスト、backend のテスト、infra の型チェック・テスト・`cdk synth`、秘密情報のスキャン（gitleaks）、Docker イメージ（prod ステージ）のビルドが通ること。すべて成功すると、最後の `ci-ok` が成功する。CI は AWS に接続しない。CI はローカルと同じイメージ（Node・Temurin・PostgreSQL）の中で実行する
- レビューでは、README の手順（`docker compose up --build`）でローカル起動して動作を確認する
- マージは **Squash and merge**（main の履歴を1機能1コミットにする）。マージ後はブランチを削除する

### main の保護（GitHub の設定。設定は自分で行う）
- main への直接 push を禁止し、Pull Request を必須にする
- CI が通っていないとマージできないようにする
- force push と削除を禁止する
- GitHub のルールセット「mainの保護」で設定済み。必須チェックは `ci-ok` だけにする。ci.yml にジョブを追加するときは `ci-ok` の `needs` にも追加する（追加しないと、そのジョブが失敗してもマージできる。decisions #74）
- main が保護されているので、docs だけの変更（roadmap のチェックなど）もブランチと PR で行う

### デプロイ
- AWS 上の環境は dev の1つだけ（https://sauna-biyori.com。docs/decisions.md #66）
- main へのマージで、GitHub Actions（`.github/workflows/push-image.yml`）が Docker イメージ（prod ステージ）を作成して ECR に push する（タグはコミットの SHA）。これだけでは動いているアプリは変わらない
- デプロイは、GitHub Actions のデプロイ用ワークフローを手動で実行し（タグを指定）、GitHub の Environments（`dev`）の必須レビュー担当者（開発者本人）が承認すると ECS が更新される（decisions #69）
- ECS の更新は、AppStack を `-c imageTag=<タグ>` を変えて `cdk deploy` する方式だけにする（CDK の外でタスク定義を変えない。decisions #79）。ワークフロー（`.github/workflows/deploy.yml`）が更新するのは AppStack だけで、ほかのスタックは手元で `cdk deploy` する（decisions #80）
- 問題があれば、デプロイ用ワークフローを1つ前のイメージのタグで実行し直して戻す（これも承認を挟む）。DB のマイグレーションは戻らないので、先に確認する。手順は docs/operations.md
- アカウント ID・ロールの ARN・ホストゾーン ID は GitHub の Secrets、Cognito の ID は Variables で渡し、リポジトリには書かない（decisions #70）
