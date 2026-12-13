# 設計上の決定事項

決めたことと理由を残す。新しく決めたら下に追記する。番号は表の最後の番号の次にする（途中の番号と重複させない）。

| # | 決定 | 理由 |
|---|---|---|
| 1 | 画面のURLと API のURL（/api/...）を分ける | 画面は人のため、APIはプログラムのためのもの。リロード時の衝突も防ぐ |
| 2 | API はJSONで送る。画像だけはS3へ直接PUT | 型を保ったまま送れる。大きなファイルをSpringに通さない |
| 3 | 対象のリソースのidはURLに、内容はボディに | REST の慣習。ルーティング・404・ログが扱いやすい |
| 4 | 自分のデータにユーザーidをURLで渡さない | トークンから特定できる。書き換えによる他人のデータ参照（IDOR）を防ぐ |
| 5 | 認証は Cognito、API は JWT（Bearer）で検証 | ログイン・メール確認・パスワード再設定を任せられる。Springがステートレスになる |
| 6 | users は cognito_sub で Cognito と結びつける。主キーは別の BIGINT | sub は変わらない。外部キーを短く保ち、認証方式の変更に強くする |
| 7 | 写真は先にアップロードしてidを得て、記録の保存時に photoIds で紐づける | 編集時の追加・削除・並び替えが単純になり、アップロードの進み具合も見せられる |
| 8 | サムネイルは sort_order = 0 の写真 | 記録と写真の循環参照を避ける。デザインでも1枚目がサムネイル |
| 9 | お気に入りは PUT（登録）と DELETE（解除）に分ける | 何度送っても同じ結果になる。ダブルクリックで状態が逆転しない |
| 10 | 一覧の並び順・ページはクエリパラメータ | 同じリソースの見せ方の違い。画面のURLにも持たせてリロードに強くする |
| 11 | DBのURLではなくS3のキーを保存 | 署名付きURLは期限切れになるため、表示のたびに作る |
| 12 | アクセストークンの有効期限は短め（15〜60分） | JWTはログアウトしても期限まで使えるため、被害の時間を短くする |
| 13 | 実行環境は ECS on Fargate（nginx と Spring の2サービス） | 開発環境のDocker資産を活かせる。サーバー管理が不要 |
| 14 | フロントは S3 + CloudFront ではなく nginx コンテナで配信 | 構成をコンテナに統一する。ALB で画面と API を同じドメインにでき、CORS が不要 |
| 15 | JWT は ALB で検証し、Spring でも検証する | 無効なリクエストを Spring に届かせない。ローカル（ALBなし）でも同じコードで動かし、多層防御にする |
| 16 | NAT Gateway は 1a に1台だけ | 短期公開・学習用のためコストを優先。外向き通信は起動時・ログ・ECS Exec に限られ、1a障害時の影響を許容する |
| 17 | S3 はゲートウェイ型VPCエンドポイントで接続 | 無料。ECRのイメージレイヤー取得をNATのデータ処理料金から外せる |
| 18 | RDS はマルチAZ、ECS タスクは 1a・1c に分散 | 可用性・耐障害性を学ぶため |
| 19 | 機密情報は Secrets Manager で管理し自動ローテーション | イメージやタスク定義に平文で持たせない |
| 20 | ALB に WAF と ACM を関連付け、TLS は ALB で終端 | 不正なリクエストを入口で止める |
| 21 | 開発環境も frontend・backend をコンテナで動かす | レビュー者が Docker だけで確認できる。Java・Node のバージョンを Dockerfile で固定し、ホストの環境の違いをなくす |
| 22 | Dockerfile は1つにして dev / prod のステージに分ける | 開発と本番でベースイメージのバージョンをそろえやすい |
| 23 | DB のテストは Testcontainers ではなく compose の db（sauna_test）を使う | コンテナ内からさらにコンテナを起動する設定が不要になる |
| 24 | ローカルの S3 互換ストレージは MinIO ではなく SeaweedFS。サービス名は製品名に依存しない `s3`、バケット作成は `amazon/aws-cli` の s3-init | MinIO は 2025-10 に無償版の Docker イメージの配布をやめ、2025-12 にメンテナンスモードになった（公式タグも取得できない）。SeaweedFS と RustFS を実際に動かして比べた（環境変数でのキー設定、aws-cli でのバケット作成、署名付き PUT・GET、CORS のプリフライト、HeadObject、DeleteObject）。どちらも条件を満たしたが、SeaweedFS は CORS を AWS と同じ PutBucketCors でバケットに設定でき、本番（CDK でバケットに CORS を設定）と同じ仕組みになる。また許可しないオリジンのプリフライトや改ざんした署名に AWS と同じく 403 を返す（RustFS は 200・400）。開発の歴史も長い（RustFS は 2026 年に 1.0） |
| 25 | prod-like プロファイルでは、ALB の代わりにリバースプロキシ（nginx、`alb` サービス）を置く | 本番の nginx は `/api/` を扱わない（ALB が振り分ける）ため、そのままでは画面から API に届かない。本番用の nginx.conf を変えずに、ALB のリスナールール（`/api/*` → Spring、それ以外 → nginx）を再現する |
| 26 | スタイルは Tailwind CSS（v4）。デザインの色・フォント・角丸・影は `src/index.css` の `@theme` にトークンとしてまとめる | トークンを1か所で管理でき、部品のクラスからデザインの意図が読める。CSS ファイルの命名や詳細度に悩まずに済む |
| 27 | TypeScript は 7 ではなく 6.0 系に固定 | typescript-eslint（8.75）が TypeScript 6.1 未満にしか対応していないため。対応したら上げる |
| 28 | `.env` がなくても `docker compose up --build` で起動できるようにする（compose.yaml の値に `${VAR:-既定値}`） | README の手順だけで画面と API を確認できるように。Cognito の ID は 1章（認証）から必要 |
| 29 | frontend・backend の dev コンテナは UID 1000 の一般ユーザーで動かす | root で動かすと、マウントしたディレクトリに作られるファイル（package-lock.json など）が root の持ち物になり、ホストで編集・削除できなくなる |
| 30 | Stop フックは、backend の起動中（healthy になる前）なら Gradle の確認をスキップする | 起動中の bootRun と Gradle のキャッシュのロックを取り合い、bootRun が失敗したため |
| 31 | Git は GitHub Flow（main と `feature/<内容>` だけ。詳細は docs/git-strategy.md） | 小規模な個人開発なので、ブランチ管理をシンプルにする。継続的に開発・デプロイしやすい |
| 32 | PR のマージは Squash and merge。マージ後にブランチを削除 | main の履歴を1機能1コミットにして、追いやすく・戻しやすくする |
| 33 | main へのマージで、イメージを作成して ECR に push し、dev 環境に自動でデプロイする。本番デプロイは GitHub Actions のデプロイ用ワークフローを手動で実行（GitHub Environments の承認あり） | dev ではマージした変更をすぐ確かめ、本番は意図しないタイミングで変わらないようにする。1つ前のイメージのタグで実行し直せば戻せる |
| 34 | GitHub のリポジトリは公開（public） | 無料プランでは非公開リポジトリに main の保護ルールを設定できない（API が 403）。レビュー者もそのまま見られる。秘密情報はコミットしない決まりなので、公開しても問題ない状態を保つ |
| 35 | Cognito のパスワードは8文字以上だけを要求し、文字種（大文字・小文字・数字・記号）は要求しない | 画面の表示（「8文字以上」）に合わせる。Cognito の既定（4種すべて必須）のままだと、画面の案内どおりに入力しても InvalidPasswordException になる |
| 36 | アクセストークン・ID トークンの有効期限は30分、リフレッシュトークンは30日 | #12 の範囲（15〜60分）の中間。Amplify がリフレッシュトークンで自動更新するので、短くしても再ログインは増えない |
| 37 | アプリクライアントは SRP（とリフレッシュトークン）だけを許可し、OAuth（Hosted UI）は無効。存在しないユーザーのエラーは隠す（PreventUserExistenceErrors） | 画面は React の独自画面で、Amplify の SRP を使う。CDK の既定では OAuth と仮のコールバック URL が有効になるため明示的に止める。ログイン時にメールアドレスの登録有無を推測させない |
| 38 | dev の確認メールは Cognito の既定の送信機能を使う（SES は使わない） | 1日50通の上限があるが、dev には十分。本番で足りなくなったら SES に切り替える |
| 39 | Spring が返す 401（トークンなし・無効）・403 も `{message}` の JSON（AuthenticationEntryPoint・AccessDeniedHandler） | エラーの形を API 全体でそろえ、画面側の処理を1つにする |
| 40 | `JwtDecoder` は issuer-uri からの自動設定ではなく JWKS の URL（`{issuer}/.well-known/jwks.json`）から作り、発行者・token_use・client_id の検証を足す | 自動設定は起動時に issuer へ通信するため、`.env` なし（#28）やネットワークなしのテストで起動できない。JWKS は最初の検証時に取得する |
| 41 | users に行がないとき、GET /api/profile は 404、それ以外の /api は 403（`CurrentUserResolver.require`） | プロフィール作成前に記録などを作らせない。404 にすると「記録がない」と区別できないため 403 にする |
| 42 | GET /api/profile の profileImageUrl は、画像機能（4章）までは常に null | 1章では画像を扱わない。レスポンスの形は先に docs/api.md に合わせておく |
| 43 | DB の状態に依存する API のテストは `@SpringBootTest` ＋ MockMvc ＋ `jwt()` ＋ `@Transactional`（sauna_test）。token_use・client_id は検証ロジックの単体テスト | `@WebMvcTest` で Service をモックすると、409・他人のデータなど DB の状態による動きを確かめられない。`jwt()` は JwtDecoder を通らない |
| 44 | ログイン済みで /、/login、/signup を開いたら /records へ移動する（`GuestOnly`）。/signup/confirm にはガードを付けない | ログイン前の画面にログインしたまま戻らないようにする。確認画面は自動ログイン後に自分で /records へ移動するため |
| 45 | 確認コードの入力後に自動ログイン（autoSignIn）できないとき（Login から来た・途中でリロードした）は、/login へ移動して「登録が完了しました。ログインしてください」を表示する | Amplify の autoSignIn は signUp を呼んだ画面の状態（メモリ）にしか残らない。パスワードを画面間で持ち回らない |
| 46 | ログイン後の ensureProfile() が失敗したら signOut してエラーを表示する | プロフィール（users の行）がないままログイン状態が残ると、/records 以降の API がすべて 403 になる |
| 47 | Cognito のエラーは `src/auth/errors.ts` で `error.name` から日本語にする。上限系（LimitExceeded・TooManyRequests・TooManyFailedAttempts）は同じ文言。知らないエラーは共通の文言 | 画面ごとに文言がぶれないようにする |
| 48 | パスワード再設定: 登録されていないメールアドレスでも「確認コードを送信しました」として NewPassword へ進む。再設定の3画面はログイン済みでも開け、ログイン済みで変更したらログアウトしてから完了画面へ | メールアドレスの登録有無を画面で推測させない（#37 と同じ考え）。ログイン済みの人も忘れたときに使えるようにする。ログアウトしないと完了画面の「ログイン画面へ戻る」が /records に飛ばされ、新しいパスワードでのログインを案内できない |
| 49 | CI（`.github/workflows/ci.yml`）はローカルと同じイメージ（Node・Temurin・PostgreSQL のタグを Dockerfile・compose.yaml とそろえる）の中で実行する。main のルールセットは CI のジョブ名を必須チェックにしている | ローカルと CI でバージョンの違いによる差を出さない。ジョブ名を変えると必須チェックが届かずマージできなくなるので、変えるときはルールセットも同時に直す |
| 50 | 写真機能（3章）までは、記録の作成で photoIds に空の配列だけを受け付け（空でなければ 400）、レスポンスの photos は常に空の配列。RecordForm の写真欄は表示だけ（「写真の追加は準備中」）、RecordDetail は写真枠と同じ大きさ・色のプレースホルダーを表示 | API・画面の形を先に docs/api.md に合わせ、3章では中身を足すだけにする |
| 51 | 「今日」「未来日」は日本時間（Asia/Tokyo）で判定する。backend は `Clock` の Bean（`common/ClockConfig`）、frontend は `src/lib/date.ts` の `todayInTokyo()` | 利用者は日本にいる。サーバー（UTC）や端末のタイムゾーンで判定すると、0時〜9時に「今日」が未来日扱いになる。Clock を注入してテストで時刻を固定する |
| 52 | 作成画面の初期値は 訪問日=今日、評価4つ=3.0、お気に入り=オフ。投稿後は `/records/{id}` へ履歴を置き換えて移動。RecordDetail の「編集する」「削除する」は 2章の編集・削除まで無効、右上のハートは 2章のお気に入りまで状態の表示だけ | 範囲外の機能のボタンもデザインどおりに配置し、押せないことを見せる。投稿後にブラウザの戻るで送信済みのフォームに戻らないようにする |

## docs と実装の食い違い（どちらに合わせたか）

| 時期 | 食い違い | 合わせた方 | 対応 |
|---|---|---|---|
| 0章 | docs は MinIO（minio・minio-init・管理画面 9001）だが、MinIO のイメージを取得できない | 実装（SeaweedFS） | dev-environment・README・backend/CLAUDE.md・architecture・roadmap を更新（#24） |
| 0章 | docs は「prod-like の nginx は 8081」だが、本番の nginx は /api を扱わないので画面から API に届かない | 実装（alb を追加） | 8081 は alb。本番の nginx.conf は docs のまま（#25） |
| 0章 | README は `.env` に Cognito の ID を記入する前提だった | 実装（.env なしでも起動） | README に「なくても起動できるが、ログインには必要」と追記（#28） |
| 0章 | README の `cd sauna-app` | 実際のディレクトリ名 | `cd saunaBiyori` に修正 |
| 0章 | roadmap は ESLint だが、Vite のテンプレートは oxlint | docs（ESLint） | oxlint を外して ESLint を入れた |
| 0章 | docs/architecture.md の nginx のキャッシュ設定は未実装 | docs のまま | 0章は try_files と /healthz だけ。キャッシュは roadmap 5章 |
| 0章 | docs/api.md のエラーの形 `{message, errors}` は未実装 | docs のまま | roadmap 1章に項目を追加。1章で実装した |
| 0章 | docs/er.md と V1__init.sql | 一致（食い違いなし） | psql の `\d` で確認 |
