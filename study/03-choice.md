# 選択式（約45分）

特に断りがなければ、正しいものを1つ選んでください。「すべて選ぶ」問題は、正しいものが2つ以上あります。
解説には、関係する docs・コードの場所を書いています。間違えた問題は、そこを読み直してください。

---

## 0章 開発環境・Git・CI

### Q1. `docker compose up --build` を実行したとき、backend が起動するのはどの時点か。
- A. db・s3 のコンテナが作られた直後
- B. db と s3 が healthy になり、s3-init が正常に終了した後
- C. frontend が起動した後
- D. すべてのイメージのビルドが終わった直後

<details><summary>解答</summary>

**B**。`depends_on` の `service_healthy`（db・s3）と `service_completed_successfully`（s3-init）。frontend は逆に backend が healthy になるのを待つ。
</details>

### Q2. `docker/db/init/` の SQL を書き換えた。反映させる方法として正しいものはどれか。
- A. `docker compose restart db`
- B. `docker compose up -d --build`
- C. `docker compose down -v` の後に `docker compose up -d --build`（データは消える）
- D. 自動で反映される

<details><summary>解答</summary>

**C**。初期化スクリプトは db-data ボリュームが空のとき（初回）だけ実行される。ボリュームを消さないと実行されない（docs/dev-environment.md）。
</details>

### Q3. backend の healthy を待たずに `docker compose exec backend ./gradlew test` を実行するとどうなりやすいか。
- A. テストが2倍速くなる
- B. 起動中の bootRun と Gradle のキャッシュのロックを取り合い、bootRun が失敗する
- C. テストが本番の DB に接続する
- D. 何も問題ない

<details><summary>解答</summary>

**B**。CLAUDE.md・decisions #30。失敗したら `docker compose up -d` で起動し直す。
</details>

### Q4. CI のジョブの `name:` を「backend（テスト）」から「backend-test」に変えた PR を出した。どうなるか。
- A. 何も起きない
- B. CI が実行されなくなる
- C. ルールセットの必須チェック（古い名前）が届かず、CI が成功してもマージできない
- D. main に直接 push できるようになる

<details><summary>解答</summary>

**C**。decisions #49。ジョブ名を変えるときは、GitHub のルールセット「mainの保護」の必須チェックも同時に直す。
</details>

### Q5. このプロジェクトの GitHub の運用として**誤っている**ものはどれか。
- A. `feature/<内容>` ブランチを最新の main から作る
- B. PR は Squash and merge でマージし、マージ後にブランチを消す
- C. docs だけの小さな変更なら main に直接 push してよい
- D. マージは人間が行う

<details><summary>解答</summary>

**C**。main は保護されているので、docs だけの変更もブランチと PR で行う（docs/git-strategy.md）。
</details>

---

## 1章 認証（Cognito・JWT）

### Q6. ログイン（パスワードの確認）を行っているのはどこか。
- A. Spring の `/api/login`
- B. nginx
- C. React から Amplify で直接呼ぶ Cognito
- D. ALB

<details><summary>解答</summary>

**C**。Spring にログイン用の API はない（CLAUDE.md）。Spring はトークンを検証するだけ。
</details>

### Q7. Spring がアクセストークンで確認していることを**すべて**選べ。
- A. 署名（Cognito の JWKS の公開鍵で）
- B. 有効期限（exp）
- C. 発行者（iss がこのユーザープール）
- D. `token_use` が `access`
- E. `client_id` がこのアプリのクライアント ID
- F. email が登録済みか

<details><summary>解答</summary>

**A・B・C・D・E**。A〜C は `JwtValidators.createDefaultWithIssuer`、D・E は `CognitoAccessTokenValidator`。アクセストークンに email は入っていない。
</details>

### Q8. ID トークンを `Authorization: Bearer` に付けて API を呼ぶとどうなるか。
- A. 200（同じユーザーなので通る）
- B. 401（`token_use` が `id` なので拒否される）
- C. 403
- D. 404

<details><summary>解答</summary>

**B**。ハンズオン2で確かめた。ID トークンは「誰か」を画面に伝えるためのもので、API の認可には使わない。
</details>

### Q9. 初回ログインのとき、`GET /api/profile` が 404 を返した。画面が次にすることはどれか。
- A. エラー画面を出す
- B. `POST /api/profile` でプロフィールを作る
- C. ログアウトする
- D. 新規登録の画面に戻す

<details><summary>解答</summary>

**B**。`ensureProfile()`。作成に失敗したときに signOut してエラーを出す（decisions #46）。
</details>

### Q10. プロフィールを作る前に `GET /api/sauna-records` を呼ぶと何が返るか。
- A. 200 の空の一覧
- B. 401
- C. 403
- D. 404

<details><summary>解答</summary>

**C**。`CurrentUserResolver.require()`（decisions #41）。トークンは正しいので 401 ではない。
</details>

### Q11. アクセストークンの有効期限を30分と短めにしている一番の理由はどれか。
- A. Cognito の料金を下げるため
- B. JWT はログアウトしても期限まで使えるので、漏れたときの被害の時間を短くするため
- C. 画面の表示を速くするため
- D. 30分ごとに利用者にログインし直してもらうため

<details><summary>解答</summary>

**B**。decisions #12・#36。Amplify がリフレッシュトークン（30日）で自動更新するので、D のようにはならない。
</details>

---

## 2章 記録（API 設計・他人のデータ）

### Q12. 他人の記録の id を指定して `GET /api/sauna-records/{id}` を呼んだ。正しい動きはどれか。
- A. 403 を返す
- B. 404 を返す（存在しないときと区別しない）
- C. 200 で中身を返す
- D. 400 を返す

<details><summary>解答</summary>

**B**。403 だと「その id の記録が存在する」ことが分かってしまう。`findByIdAndUserId` で必ず user_id でも絞る。
</details>

### Q13. 一覧の並び順の最後に必ず `id` を加えている理由はどれか。
- A. id で並べると速いから
- B. 同じ値（同じ訪問日など）の記録の順番を確定させ、ページ送りで重複・抜けが起きないようにするため
- C. id が新しい順に表示したいから
- D. SQL の文法上必要だから

<details><summary>解答</summary>

**B**。`RecordSort`（穴埋め F7）。
</details>

### Q14. 訪問日の「未来日」の判定を日本時間の `Clock` で行っている。もしサーバーの時刻（UTC）の「今日」で判定していたら、何が起きるか。
- A. 何も起きない
- B. 日本時間の 0時〜9時に、その日（日本時間の今日）を訪問日にすると、未来日として 400 になる
- C. 日本時間の 15時〜24時に、明日の日付を訪問日にできてしまう
- D. 夏時間で1時間ずれる

<details><summary>解答</summary>

**B**。例えば日本時間で 13日 0:30 は、UTC では 12日 15:30。UTC の「今日」は 12日なので、日本時間の今日（13日）が「未来日」と判定される（decisions #51）。日本時間の 9時〜24時は UTC でも同じ日付なので問題は起きない。UTC が日本時間より先の日付になることはないので、C は起きない。
テストは時刻を固定した Clock で、この境目（`2026-12-12T15:30Z`）を確かめている（`SaunaRecordControllerTest` の `NOW` と `TODAY_JST`）。
</details>

### Q15. お気に入りの API を `PUT`（登録）と `DELETE`（解除）に分けた理由はどれか。
- A. REST では POST が禁止されているから
- B. 何度送っても同じ結果になり（冪等）、ダブルクリックや再送で状態が逆転しないから
- C. レスポンスを速くするため
- D. Spring がトグルに対応していないから

<details><summary>解答</summary>

**B**。decisions #9・#56。画面は押した後の状態を送る。
</details>

---

## 3章 写真（S3）

### Q16. 写真のアップロードの順番として正しいものはどれか。
- A. 画面 → Spring（ファイルを送る）→ S3
- B. `POST /api/photos/upload-url` → S3 へ直接 PUT → `POST /api/photos/{id}/complete` → 記録の保存で `photoIds` を送る
- C. 記録を保存 → 写真をアップロード → 記録を更新
- D. S3 へ直接 PUT → `POST /api/photos` でファイルの URL を登録

<details><summary>解答</summary>

**B**。docs/api.md の「ブラウザ側の手順」。decisions #7。
</details>

### Q17. 署名付き PUT の URL で、Content-Length（サイズ）を署名に含めていない。サイズの上限はどこで守っているか。
- A. 守っていない
- B. upload-url で申告されたサイズを信用する
- C. complete で S3 の HeadObject を使い、実物のサイズを確かめる（超えていれば S3 から消して 400）
- D. S3 のバケットの設定

<details><summary>解答</summary>

**C**。decisions #57。ハンズオン5で、11MB のファイルが PUT できてしまい、complete で弾かれることを確かめた。
</details>

### Q18. DB に署名付きURLではなく S3 のキーを保存する理由はどれか。
- A. URL は長すぎて VARCHAR(255) に入らないから
- B. 署名付きURLは期限が切れるので、表示のたびに作る必要があるから
- C. キーのほうが検索が速いから
- D. S3 の仕様で URL を保存できないから

<details><summary>解答</summary>

**B**。decisions #11。
</details>

### Q19. 記録を削除するとき、S3 のファイルを DB のコミット**後**に消す理由はどれか。
- A. S3 の API が遅いから
- B. コミット前に消すと、その後に DB がロールバックされたとき、DB にはあるのに S3 にはない写真ができる（S3 の削除は元に戻せない）
- C. Spring の仕様でトランザクション中は S3 を呼べないから
- D. 料金が安くなるから

<details><summary>解答</summary>

**B**。`StorageService.deleteAfterCommit`（穴埋め F9）。逆にコミット後の削除が失敗すると「S3 にあって DB にない孤立ファイル」になるが、こちらは表示が壊れないので、ログで拾って後で消す（decisions #60）。
</details>

### Q20. 記録の一覧のサムネイルを、記録ごとに SQL を発行せず、ページの分を1回のクエリで取っている。この問題の名前は何か。
- A. デッドロック
- B. N+1 問題
- C. SQL インジェクション
- D. ファントムリード

<details><summary>解答</summary>

**B**。`PhotoService.thumbnailUrlsOf`（`sauna_record_id IN (...) AND sort_order = 0`）。テストでは Hibernate の statistics で実行した SQL の数を比べている（decisions #59）。
</details>

### Q21. backend のテストで S3 をモックにせず、compose の s3（SeaweedFS）に実際に PUT している。その利点として最も適切なものはどれか。
- A. テストが速くなる
- B. 署名・Content-Type・HeadObject・CORS など、モックでは再現できない実際の動きを確かめられる
- C. 本番の S3 と完全に同じ動きが保証される
- D. AWS の料金がかからない

<details><summary>解答</summary>

**B**。ただし C は誤り。S3 互換ストレージは完全に同じではない（ハンズオン5の問い6：`Authorization` ヘッダーを付けた PUT は、SeaweedFS は通すが本物の S3 はエラー）。5章では本物の S3 で一通り確かめる。
</details>

---

## 4章 マイページ

### Q22. マイページについて**誤っている**ものはどれか。
- A. メールアドレスとパスワードの変更は、Amplify から Cognito を直接呼ぶ（Spring は関わらない）
- B. プロフィール画像は、写真と同じ「署名付きURLで S3 へ直接 PUT → サーバーが HeadObject で確認」の仕組み
- C. `PUT /api/profile/image` の `key` は、自分のプレフィックス（`users/{id}/profile/`）で始まっていれば何でも受け付ける
- D. 古いプロフィール画像は、DB の更新がコミットされた後に S3 から消す

<details><summary>解答</summary>

**C**。プレフィックスの後ろが `UUID.jpg`・`UUID.png` の形であることまで確認する（`../` 対策。穴埋め F12、decisions #62）。
</details>

---

## 5章の予習（AWS）

### Q23. 本番で `/api/*` へのリクエストの JWT を検証するのはどこか。**すべて**選べ。
- A. ALB
- B. nginx
- C. Spring
- D. WAF

<details><summary>解答</summary>

**A・C**。ALB で無効なリクエストを止め、Spring でも同じ検証をする（ローカルに ALB がないため・多層防御。decisions #15）。WAF は SQL インジェクションやレート制限などのルールで検査するが、JWT の検証はしない。
</details>

### Q24. ALB のヘルスチェックについて正しいものはどれか。
- A. ヘルスチェックもリスナールールを通るので、JWT が必要
- B. ヘルスチェックはリスナールールを通らないので JWT は不要。Spring は `/actuator/health` を認証なしで公開している
- C. ヘルスチェックは HTTPS:443 で行う
- D. nginx と Spring は同じパスでヘルスチェックする

<details><summary>解答</summary>

**B**。architecture.md「入口」。nginx は `/healthz`、Spring は `/actuator/health`（ポート 8080）。
</details>

### Q25. ECS のタスクをプライベートサブネットに置いた。タスクの起動時に、ECR からイメージを取ってくる通信はどこを通るか。
- A. ALB
- B. ECR の API は NAT Gateway、イメージのレイヤー（中身は S3 にある）は S3 のゲートウェイ型エンドポイント
- C. インターネットゲートウェイに直接
- D. RDS

<details><summary>解答</summary>

**B**。decisions #17。大きなレイヤーの通信を NAT のデータ処理料金から外せる。
</details>

### Q26. 「使わない期間は RDS を停止しておけば、ずっと料金がかからない」は正しいか。
- A. 正しい
- B. 誤り。停止しても7日たつと自動で起動する。ストレージの料金もかかり続ける
- C. 誤り。RDS は停止できない
- D. 正しいが、マルチAZ のときだけ

<details><summary>解答</summary>

**B**。architecture.md「コストの注意」の運用をするときは、7日ごとに止め直すか、環境ごと削除する。
</details>

### Q27. 5章で、デプロイの前に `cdk diff` で必ず確かめるべきものはどれか。
- A. 新しく作るリソースの数
- B. 既存のリソースが replace（作り直し）や destroy（削除）になっていないか。特に RDS・写真バケット・Cognito
- C. TypeScript の型エラー
- D. 料金の合計

<details><summary>解答</summary>

**B**。コンストラクト ID の変更や、作成後に変えられないプロパティ（RDS の暗号化、Cognito の必須属性など）の変更は「作り直し」になる。infra/CLAUDE.md でも、`cdk deploy` の前に `cdk diff` を見せることになっている。
</details>

### Q28. CDK のコードで Output や description に日本語を書いた。何が起きるか。
- A. エラーでデプロイできない
- B. CloudFormation に「?」に化けて保存され、`cdk diff` に毎回差分が出続ける
- C. 自動で英語に翻訳される
- D. 問題なく表示される

<details><summary>解答</summary>

**B**。infra/CLAUDE.md。CloudFormation に渡る文字列は英語（ASCII）で書く。コードのコメントは日本語でよい。
</details>

### Q29. frontend のイメージには、ビルドの時点で Cognito の ID（`VITE_USER_POOL_ID` など）が埋め込まれる。ここから言えることを**すべて**選べ。
- A. `VITE_` で始まる値はブラウザに配られる JS に入るので、秘密の値を入れてはいけない
- B. dev と prod でユーザープールが違えば、frontend のイメージは環境ごとにビルドする必要がある
- C. 実行時に環境変数を変えれば、同じイメージで別の環境のユーザープールを使える
- D. ユーザープール ID とクライアント ID は、公開されても問題ない値である

<details><summary>解答</summary>

**A・B・D**。C は誤り（ビルド済みの JS に値が入っているので、実行時の環境変数は効かない）。「dev で確かめたイメージをそのまま prod に出す」には、環境ごとにビルドするか、実行時に設定ファイルを読む方式に変える必要がある。5章で決めること。
</details>

### Q30. GitHub Actions から AWS を操作するとき、OIDC を使う利点として正しいものはどれか。
- A. デプロイが速くなる
- B. 長期間有効なアクセスキーを GitHub に保存しなくてよく、引き受けられる条件（リポジトリ・ブランチ・Environment）をロールの信頼ポリシーで絞れる
- C. AWS の料金が安くなる
- D. IAM ロールが不要になる

<details><summary>解答</summary>

**B**。architecture.md「IaC・デプロイ」、穴埋め F20。
</details>

### Q31. ECS のサービスで「デプロイのサーキットブレーカー（ロールバックあり）」を有効にする。何をしてくれるか。
- A. 料金が予算を超えたらタスクを止める
- B. 新しいタスクが起動に失敗し続けたら、デプロイを失敗とみなして前のタスク定義に戻す
- C. WAF でリクエストが多すぎたら遮断する
- D. RDS のフェイルオーバーを行う

<details><summary>解答</summary>

**B**。例えば新しいイメージで Spring が起動できない（マイグレーションの失敗、設定の漏れ）とき、ヘルスチェックに通らないタスクを作り続けずに元に戻す。
</details>

### Q32. 本番では Spring のタスクが2つ同時に起動することがある。このとき Flyway のマイグレーションについて正しいものはどれか。
- A. 2つのタスクが同じマイグレーションを2回実行して壊れる
- B. Flyway は DB のロックで同時実行を防ぐので、片方が適用し、もう片方は適用済みと判断する
- C. マイグレーションは手動で実行する必要がある
- D. ECS が自動で1つずつ起動するので問題にならない

<details><summary>解答</summary>

**B**。Flyway は PostgreSQL ではロックを取ってから `flyway_schema_history` を確認する。ただし、時間のかかるマイグレーション（大きなテーブルの変更）は、その間ほかのタスクの起動を待たせ、ヘルスチェックに失敗する原因になる。5章以降でテーブルを変えるときは、マイグレーションの重さにも注意する。
</details>
