# サウナ日和

サウナに行った記録（施設名・訪問日・写真・評価・感想）を残す Web アプリです。
React + Vite（フロント）、Spring Boot（API）、PostgreSQL、Amazon Cognito（認証）。

## ローカルで動かす（レビューの方へ）

必要なもの: Docker（Docker Desktop など）と Git だけです。Java や Node.js のインストールは不要です。

- **メモリの目安**: Docker に 4GB 以上を割り当ててください（PC 本体は 8GB 以上）。起動しているだけで合計 約1.4GB、テストを実行すると 約2.5GB 使います（backend が 1〜2GB）。Docker Desktop では Settings → Resources → Memory で確認できます
- **Apple Silicon の Mac** でも動きます（使っている Docker イメージはすべて linux/arm64 に対応しています）
- **ディスク**: Docker イメージ・ビルドキャッシュ・依存ライブラリで 約6GB 使います

1. リポジトリを取得する
   ```
   git clone <リポジトリのURL>
   cd saunaBiyori
   ```
2. 設定ファイルを作る
   ```
   cp .env.example .env
   ```
   `.env` に Cognito の dev 用 ID（`USER_POOL_ID`、`USER_POOL_CLIENT_ID`）を記入します。値はリポジトリには書いていないので、開発者に問い合わせてください。
   （`.env` がなくても起動はできますが、ログイン・新規登録には Cognito の ID が必要です）
3. 起動する（初回はイメージの作成に数分かかります）
   ```
   docker compose up --build
   ```
4. ブラウザで http://localhost:5173 を開く（API のヘルスチェックは http://localhost:8080/actuator/health）
5. 「新規登録」からアカウントを作る（実在するメールアドレスに確認コードが届きます。迷惑メールフォルダに入ることがあります）

止めるときは `Ctrl + C` のあと `docker compose down`。データも消すときは `docker compose down -v`。

## 確認してほしいこと
- 新規登録 → 確認コード → ログイン
- サウナ記録の作成（写真つき）・一覧（並び替え・ページ送り）・閲覧・編集・削除・お気に入り
- マイページ（プロフィール画像、ユーザー名の変更、ログアウト）

## 困ったとき
| 症状 | 対処 |
|---|---|
| ポートが使われていると出る | 5173、8080、5432、9000（prod-like では 8081 も）を使っている他のアプリを止める |
| 初回の起動が終わらない | 初回は Gradle・npm の依存ライブラリのダウンロードに数分かかります。`docker compose logs -f backend` で進み具合を確認 |
| 画面は出るが API がエラー | `docker compose logs backend` でエラーを確認 |
| 最初からやり直したい | `docker compose down -v` → `docker compose up --build` |
| 更新を取り込んだ後に画面がエラー（パッケージが見つからない） | `docker compose exec frontend npm ci` |
| backend が起動しない（Gradle の lock のエラー、依存ライブラリのダウンロードの一時的なエラー） | `docker compose up -d` でもう一度起動する |
| Linux で backend が `'/app' does not exist, can't be written to` で止まる | コンテナは UID 1000 のユーザーで動き、マウントしたフォルダに書き込みます。`id -u` が 1000 のユーザーで clone してください（`sudo git clone` しない）。詳しくは docs/dev-environment.md の「ファイルの持ち主」 |

## ドキュメント
- 仕様: `docs/`（API: api.md、テーブル: er.md、画面: screens.md、開発環境: dev-environment.md、AWS: architecture.md、運用: operations.md）
- Claude Code 向けの指示: `CLAUDE.md`
