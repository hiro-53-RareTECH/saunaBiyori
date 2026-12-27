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
AWS に作る環境は dev の1つだけで、https://sauna-biyori.com で公開する（decisions #66〜#71）。1ブランチ = 下の1項目。上から順に進める。
リポジトリは Public なので、AWS のアカウント ID・Route 53 のホストゾーン ID・Cognito の ID はリポジトリに書かない（ローカルは `.env` と `cdk -c`、CI は GitHub の Variables。decisions #70）。
5-3 の `cdk deploy` は、ドメインの登録とネームサーバーの切り替えが終わり、5-4 にすぐ進めるようになってから行う（decisions #71）。

- [ ] 5-1 `feature/prod-readiness`: アプリ側の本番準備（AWS には何も作らない）
  - frontend: nginx.conf（try_files、/healthz）と prod ステージの確認、キャッシュ設定（`index.html` は no-cache、`/assets/` は長期キャッシュ）
  - backend: /actuator/health、ALB 配下の設定（forward-headers・graceful shutdown）、DB 認証情報のローテーション対応
  - docker compose の prod-like プロファイルで nginx + Spring を確認
- [ ] 5-2 `feature/ci`: デプロイの前提になる CI の見直し（PR ごとの CI は 0章で作成済み）
  - prod イメージのビルドに Cognito の ID（`VITE_*`）を GitHub の Variables から渡せるようにする
  - infra の `cdk synth`（ダミーの context）を CI で確認、秘密情報のスキャンを追加（Public リポジトリのため）
- [ ] 5-3 `feature/infra-network-data`: NetworkStack（VPC、NAT 1台、S3エンドポイント、Flow Logs）、DataStack（RDS マルチAZ、Secrets Manager ローテーション、写真バケット）
  - ホストゾーン ID・ドメイン名などを `-c` で受け取る仕組み（`lib/config.ts`）。`cdk.context.json` はアカウント ID が入るのでコミットしない
  - `cdk diff` まで。deploy はドメインとネームサーバーの準備ができてから人間が行う
- [ ] 5-4 `feature/infra-app`: AppStack（ECR、ECS 2サービス、ALB のルールと JWT 検証、ACM（DNS 検証）、WAF、Route 53 の Alias レコード）
  - ホストゾーンはコンソールで作成済みのものを ID で参照する（CDK では作らない）。Cognito は既存の dev のユーザープール
  - 最初のイメージは 5-5 のワークフローがまだないので、手動で ECR に push してから ECS サービスを作る
- [ ] 5-5 `feature/deploy-workflow`: GitHub Actions（OIDC）のデプロイ用ワークフロー
  - main へのマージでワークフローが始まり、GitHub の Environments（dev）の必須レビュー担当者が承認したら、イメージを作成して ECR に push（タグはコミットの SHA）→ ECS を更新
  - 手動実行（タグを指定）で1つ前のイメージに戻せる（これも承認を挟む）。OIDC のロール（CDK）は Environment `dev` のジョブからだけ引き受けられるようにする（承認前に AWS に触れない）
- [ ] 5-6 `feature/ops`: ECS Exec で接続できるか確認、予算アラート（AWS Budgets）、使わない期間の停止と公開終了時の削除の手順

## 6. 運用
- [ ] S3 にあって DB にない孤立ファイルの掃除（定期処理）（記録の削除などで S3 の削除に失敗したもの。ERROR ログ「S3 のオブジェクトを削除できませんでした」で見つかる。decisions #60）。アップロードしたがプロフィールに設定しなかった画像（`users/{id}/profile/` のうち users.profile_image_key にないもの。decisions #62）も対象
