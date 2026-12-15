# ハンズオン（約2時間55分）

コマンドを実行する前に「どうなるか」を予想して書き、実行してから答え合わせをしてください。
予想と結果が違ったところが、いちばん学べるところです。

共通で使う変数（ターミナルを開き直したら設定し直す）:
```bash
API=http://localhost:8080
```

---

## ハンズオン1. 開発環境の中身を見る（0章・15分）

### 1-1. サービスと起動順
```bash
docker compose ps -a
```
```bash
docker compose config backend
```

**問い**
1. `s3-init` だけ状態が `Exited (0)` なのはなぜか。異常ではないのか
2. `frontend` は `backend` が healthy になるまで起動しない。compose.yaml のどの設定でそうなっているか
3. `docker compose config backend` の出力で、`USER_POOL_ID` に入っている値はどこから来たか

<details><summary>解答</summary>

1. 異常ではない。s3-init はバケットを作って CORS を設定したら終了する「1回だけ動く」サービス（`docker/s3/init.sh`）。backend は `depends_on` の `condition: service_completed_successfully` で、s3-init が**正常に終了したこと**を待ってから起動する
2. `depends_on: backend: condition: service_healthy`。healthy かどうかは backend の `healthcheck`（`curl -fsS http://localhost:8080/actuator/health`）で決まる
3. ルートの `.env`。compose.yaml の `${USER_POOL_ID:-}` は「`.env` かシェルの環境変数にあればその値、なければ空」という意味（decisions #28：`.env` がなくても起動できるようにするため）

**【5章へ】** ECS には `depends_on` のような「DB の準備ができるまで待つ」仕組みがない。RDS が使えるようになる前に Spring が起動すると失敗するが、ECS がタスクを作り直して、そのうち成功する。また ALB は compose の healthcheck の代わりに、ターゲットグループのヘルスチェック（`/actuator/health` と `/healthz`）でタスクの状態を見る。
</details>

### 1-2. DB を見る
```bash
docker compose exec db psql -U sauna -l
```
```bash
docker compose exec db psql -U sauna -d sauna -c '\d sauna_photos'
```
```bash
docker compose exec db psql -U sauna -d sauna -c 'SELECT version, description, success FROM flyway_schema_history;'
```

**問い**
4. DB が `sauna` と `sauna_test` の2つあるのはなぜか。`sauna_test` はいつ・何が作ったか
5. `sauna_photos.sauna_record_id` に `NOT NULL` が付いていないのはなぜか
6. テーブルを作ったのは誰か（JPA の `ddl-auto` ではない）。`flyway_schema_history` は何のためにあるか

<details><summary>解答</summary>

4. `sauna` は開発用、`sauna_test` は backend のテスト用（テストのデータで開発用のデータを汚さないため）。`docker/db/init/` のスクリプトが、db-data ボリュームが空のとき（初回）だけ作る。スクリプトを変えたら `docker compose down -v` が必要
5. 写真は「先にアップロードして id をもらい、記録の保存時に紐づける」流れ（decisions #7）なので、アップロード直後はまだ記録がない。紐づかないまま24時間たった写真は定期削除の対象になる
6. Flyway（`backend/src/main/resources/db/migration/V1__init.sql`）。JPA は `ddl-auto: validate` で、テーブルとエンティティが合っているか確かめるだけ。`flyway_schema_history` は「どのマイグレーションを適用済みか」の記録で、Spring の起動時に未適用のものだけを実行する

**【5章へ】** 本番の RDS にも、Spring の起動時に Flyway がマイグレーションを実行する（architecture.md「IaC・デプロイ」5）。適用済みの `V1__init.sql` を書き換えると、チェックサムが変わって起動に失敗する。変更は必ず `V2__...sql` を追加して行う（`.claude/rules/db-migration.md`）。
</details>

### 1-3. コンテナのユーザーと S3 の CORS
```bash
docker compose exec backend id
```
```bash
docker compose run --rm --entrypoint aws s3-init --endpoint-url http://s3:9000 s3api get-bucket-cors --bucket sauna-photos
```

**問い**
7. backend が UID 1000 の一般ユーザーで動いているのはなぜか（decisions #29）
8. CORS の `AllowedOrigins` に `http://localhost:5173` と `http://localhost:8081` がある。API（Spring）には CORS を設定していないのに、なぜ S3 にだけ必要なのか

<details><summary>解答</summary>

7. ソースをマウントしているので、root で動かすと、コンテナが作ったファイル（package-lock.json、build/ など）が root の持ち物になり、ホストで編集・削除できなくなる。README のレビューの準備（A-1）で、Linux で clone したユーザーが UID 1000 でないと backend が起動しなかったのも、これが原因
8. 画面（5173）と API は Vite の proxy で同じオリジン（5173）から呼んでいるので、CORS が不要。S3（9000）は**別のオリジン**で、ブラウザから直接 PUT・GET するので、S3 の側で画面のオリジンを許可する必要がある

**【5章へ】** 本番では ALB が画面と API を同じドメインにまとめるので、やはり API に CORS は要らない（decisions #14）。写真バケットの CORS は CDK で設定し、許可するオリジンは本番のドメイン（例: `https://sauna.example.com`）だけにする。ローカルの `docker/s3/cors.json` と同じ内容を、2か所で管理することになる（decisions #61 の⑦）。
</details>

---

## ハンズオン2. JWT を分解する（1章・20分）

### 2-1. トークンを取り出す
1. http://localhost:5173 でログインする
2. ブラウザの開発者ツールの Console で、次を実行してアクセストークンをコピーする
   ```js
   Object.entries(localStorage).find(([k]) => k.endsWith('.accessToken'))[1]
   ```
3. ターミナルで変数に入れる（`'` で囲む）
   ```bash
   TOKEN='ここに貼る'
   ```
4. 同じ方法で ID トークン（`.idToken`）も取り出して `ID_TOKEN` に入れておく

### 2-2. 中身を見る
JWT は「ヘッダー.ペイロード.署名」の3つを `.` でつないだもの。ペイロードを base64url でデコードする（ホストに Node は要らない。frontend のコンテナの Node を使う）。
```bash
docker compose exec -T frontend node -e 'const p=process.argv[1].split(".")[1]; console.log(JSON.stringify(JSON.parse(Buffer.from(p,"base64url")),null,2))' "$TOKEN"
```
同じコマンドの `"$TOKEN"` を `"$ID_TOKEN"` に変えて、ID トークンも見る。

**問い**
1. アクセストークンの `sub`、`iss`、`token_use`、`client_id`、`exp - iat` の値を書き出す。`exp - iat` は何秒で、どの設定から来ているか
2. アクセストークンに `email` はあるか。マイページはメールアドレスをどこから取って表示しているか
3. アクセストークンと ID トークンで、`token_use` と「アプリのクライアント ID が入っている項目名」はどう違うか
4. `sub` は DB のどの列と結びつくか。`users.id` ではなく `cognito_sub` を別に持つのはなぜか

<details><summary>解答</summary>

1. `token_use` は `access`、`client_id` は `.env` の `USER_POOL_CLIENT_ID` と同じ値、`iss` は `https://cognito-idp.ap-northeast-1.amazonaws.com/<USER_POOL_ID>`。`exp - iat` は 1800秒（30分）で、`infra/lib/auth-stack.ts` の `accessTokenValidity: Duration.minutes(30)`（decisions #36）
2. ない（CLAUDE.md の「ハマりどころ」）。マイページは Amplify の `fetchUserAttributes()` で Cognito から取得している。API（`GET /api/profile`）も email を返さない
3. ID トークンは `token_use: "id"` で、クライアント ID は `aud` に入っている。アクセストークンは `token_use: "access"` で、クライアント ID は `client_id`（`aud` はない）。そのため Spring の `CognitoAccessTokenValidator` は `aud` ではなく `client_id` を確認している
4. `users.cognito_sub`（UUID、UNIQUE）。sub は Cognito が決めた変わらない ID だが、外部キーに使うと長くなるうえ、認証方式を変えたときに全テーブルに影響する。主キーは別の BIGINT にして、外部キーを短く保つ（decisions #6）
</details>

### 2-3. 401 になるケース
予想してから実行する。
```bash
curl -s -i $API/api/profile
```
```bash
curl -s -i -H "Authorization: Bearer $ID_TOKEN" $API/api/profile
```
```bash
curl -s -i -H "Authorization: Bearer ${TOKEN}x" $API/api/profile
```
```bash
curl -s -i -H "Authorization: Bearer $TOKEN" $API/api/profile
```
（3つ目の `${TOKEN}x` は、末尾（署名の部分）に1文字足して署名を壊したトークン）

**問い**
5. 4つのステータスコードを書く。1〜3つ目の 401 は、Spring のどこで弾かれたか（それぞれ別の理由）
6. 401 のボディ `{"message":"ログインしてください"}` は、`GlobalExceptionHandler`（`@RestControllerAdvice`）ではなく、どのクラスが返しているか。それはなぜか
7. ログアウトしても、コピーした `$TOKEN` は 30分たつまで API で使える。なぜか。どう対策しているか

<details><summary>解答</summary>

5. 401・401・401・200
   - 1つ目: トークンがない → 認証されていないので、`authenticationEntryPoint` が 401
   - 2つ目: 署名・発行者は正しいが、`CognitoAccessTokenValidator` の `token_use == "access"` で失敗
   - 3つ目: JWKS（Cognito の公開鍵）による署名の検証で失敗
6. `auth/JsonSecurityErrorHandler`（`AuthenticationEntryPoint` と `AccessDeniedHandler` を実装）。認証は Controller より前の Spring Security の**フィルター**で行われるので、Controller の例外を扱う `@RestControllerAdvice` には届かない（decisions #39）。`WWW-Authenticate: Bearer` のヘッダーもここで付けている
7. JWT は署名と期限だけで検証する（サーバーが「ログアウトした」ことを覚えていない）ので、ステートレスな代わりに途中で取り消せない。対策は有効期限を短くすること（30分。decisions #12・#36）。Amplify がリフレッシュトークンで自動更新するので、短くしても利用者の再ログインは増えない

**【5章へ】** 本番では、1〜3つ目のリクエストは **ALB の JWT 検証で 401** になり、Spring まで届かない（decisions #15）。ALB には `token_use=access` と `client_id` のクレームの検証を設定する（infra/CLAUDE.md）。Spring でも同じ検証を残すのは、ローカルに ALB がないことと、多層防御のため。
</details>

---

## ハンズオン3. プロフィールがないとき（1章・4章・10分）

**注意: この操作で自分の users の行を消す。記録・写真も CASCADE で消えるので、記録を作る前（ハンズオン4の前）に行う。**

ハンズオン2で見た `sub` を使う。
```bash
SUB='ハンズオン2で見たsub'
```
```bash
docker compose exec db psql -U sauna -d sauna -c "DELETE FROM users WHERE cognito_sub = '$SUB';"
```
予想してから実行する。
```bash
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $TOKEN" $API/api/profile
```
```bash
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $TOKEN" "$API/api/sauna-records"
```
```bash
curl -s -w '\n%{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"username":"  サウナー  "}' $API/api/profile
```
最後のコマンドをもう一度実行する。

**問い**
1. 1つ目と2つ目のステータスコードは何か。なぜ別のコードにしているか（decisions #41）
2. 3つ目のレスポンスの `username` はどうなったか。2回目の POST は何を返したか
3. 画面では、初回ログインのときにこの「404 なら POST」をどこで行っているか。それが失敗したら画面はどうするか（decisions #46）

<details><summary>解答</summary>

1. 404 と 403。`GET /api/profile` の 404 は「プロフィールがまだない」という正常な状態で、画面はこれを見て POST する。それ以外の API は `CurrentUserResolver.require()` が 403 を返す。404 にすると「記録が見つからない」と区別できなくなる
2. 前後の空白（全角を含む）を取り除いた `サウナー` で保存される（docs/api.md）。2回目は 409（作成済み）
3. `frontend/src/auth/ensureProfile.ts`。`getProfile()` が 404 なら `fetchUserAttributes()` の `preferred_username` で `createProfile()` する。ログイン後にこれが失敗したら signOut してエラーを表示する（プロフィールがないままログイン状態が残ると、以降の API がすべて 403 になるため）
</details>

---

## ハンズオン4. 記録 API と「他人のデータ」（2章・20分）

### 4-1. 入力チェックとエラーの形
予想してから実行する（訪問日は今日より前の日付にする）。
```bash
curl -s -w '\n%{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"saunaName":"テストの湯","visitDay":"2026-12-01","photoIds":[],"saunaRoom":4.5,"coldBath":4.0,"relaxationArea":3.5,"overallScore":4.2,"favorite":false,"feedback":""}' \
  $API/api/sauna-records
```
レスポンスの `id` を控える。
```bash
REC_ID=控えたid
```
次の4つも試す。
```bash
curl -s -w '\n%{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"saunaName":"","visitDay":"2099-01-01","photoIds":[],"saunaRoom":5.5,"coldBath":4.05,"relaxationArea":3,"overallScore":3,"favorite":false}' \
  $API/api/sauna-records
```
```bash
curl -s -w '\n%{http_code}\n' -H "Authorization: Bearer $TOKEN" "$API/api/sauna-records?sort=popular"
```
```bash
curl -s -w '\n%{http_code}\n' -H "Authorization: Bearer $TOKEN" "$API/api/sauna-records?page=999"
```
```bash
curl -s -w '\n%{http_code}\n' -H "Authorization: Bearer $TOKEN" "$API/api/sauna-records/abc"
```

**問い**
1. 2つ目のリクエストの `errors` にどの項目が入ったか。`visitDay` の未来日のエラーは入ったか。入らなかったなら、なぜか
2. `sort=popular` と `page=999` はそれぞれどうなったか。`page=999` で 400 にしないのはなぜか（decisions #53）
3. 1つ目で `feedback` に空文字を送った。DB には何が保存されたか（`SELECT feedback FROM sauna_records WHERE id = $REC_ID` で確かめる）

<details><summary>解答</summary>

1. `saunaName`・`saunaRoom`・`coldBath` が入る（`@Valid` の入力チェック。`GlobalExceptionHandler.handleValidation` が `{message, errors}` にまとめる）。`visitDay` の未来日は**入らない**。未来日のチェックは「今日」が必要なので `SaunaRecordService.requireNotFuture()`（日本時間の `Clock`）で行っており、`@Valid` で 400 になった時点で Service まで進まないため。入力チェックが2段階になっていることに注意
2. `sort=popular` は 400（`errors.sort`。`RecordSort.from()` が決めた値だけを受け付ける）。`page=999` は 200 で、最後のページ（記録が1件なら `page: 1`）が返る。記録を削除してページが減ったときや、古いブックマークを開いたときに空の画面を出さないため。画面は返ってきた `page` に URL を合わせる
3. `NULL`（`SaunaRecord.apply()` が空文字を「なし」として保存する）
</details>

### 4-2. 他人の記録にアクセスする（IDOR）
DB に「他人」と、その人の記録を直接作る。
```bash
docker compose exec db psql -U sauna -d sauna -c "INSERT INTO users (cognito_sub, username) VALUES (gen_random_uuid(), 'other-user') RETURNING id;"
```
返った id を使って、記録を作る。
```bash
OTHER_USER_ID=返ったid
```
```bash
docker compose exec db psql -U sauna -d sauna -c "INSERT INTO sauna_records (user_id, sauna_name, visit_day, sauna_room, cold_bath, relaxation_area, overall_score) VALUES ($OTHER_USER_ID, '他人のサウナ', '2026-12-01', 3, 3, 3, 3) RETURNING id;"
```
```bash
OTHER_REC_ID=返ったid
```
自分のトークンで、他人の記録を読む・変える・消す・お気に入りにする。
```bash
curl -s -w '\n%{http_code}\n' -H "Authorization: Bearer $TOKEN" $API/api/sauna-records/$OTHER_REC_ID
```
```bash
curl -s -w '\n%{http_code}\n' -X DELETE -H "Authorization: Bearer $TOKEN" $API/api/sauna-records/$OTHER_REC_ID
```
```bash
curl -s -w '\n%{http_code}\n' -X PUT -H "Authorization: Bearer $TOKEN" $API/api/sauna-records/$OTHER_REC_ID/favorite
```
```bash
docker compose exec db psql -U sauna -d sauna -c "SELECT id, sauna_name, favorite FROM sauna_records WHERE id = $OTHER_REC_ID;"
```
自分の記録のお気に入りを2回続けて登録する。
```bash
for i in 1 2; do curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H "Authorization: Bearer $TOKEN" $API/api/sauna-records/$REC_ID/favorite; done
```

**問い**
4. 他人の記録へのアクセスは、すべて何を返したか。403 にしないのはなぜか
5. そのステータスを返しているのはどのメソッドか。どのリポジトリのメソッドで絞っているか
6. API の URL に「自分のユーザー ID」を入れない（`/api/users/1/records` のようにしない）のはなぜか（decisions #4）
7. お気に入りを `POST /toggle` にせず、`PUT`（登録）と `DELETE`（解除）に分けたのはなぜか。2回続けて登録したときの結果と関連づけて答える

<details><summary>解答</summary>

4. すべて 404。403 は「存在するが権限がない」ことを教えてしまうので、他人の記録があるかどうかを推測できる。「ない」のと区別しない（CLAUDE.md の決まり）。DB を見ると、他人の記録は消えておらず、favorite も false のまま
5. `SaunaRecordService.findOwn()` が `NotFoundException` を投げる。`SaunaRecordRepository.findByIdAndUserId(id, user.getId())` で、id と user_id の両方で絞っている。`user` はトークンの sub から `CurrentUserResolver` で特定したもの
6. ユーザーはトークンから特定できる。URL のユーザー ID を使うと、数字を書き換えるだけで他人のデータを見られる穴（IDOR）になりやすい
7. 2回登録しても 2回とも 204 で、状態は「登録済み」のまま（何度送っても同じ結果＝冪等）。トグルだとダブルクリックや再送で状態が逆転する（decisions #9）。画面は押した後の状態を送るので、連打しても最後の状態になる

後片付け（他人のユーザーを消すと、その記録も CASCADE で消える）:
```bash
docker compose exec db psql -U sauna -d sauna -c "DELETE FROM users WHERE username = 'other-user';"
```
</details>

### 4-3. テストで確かめている場所を探す
```bash
grep -n "void .*Other" backend/src/test/java/com/saunabiyori/record/SaunaRecordControllerTest.java
```

**問い**
8. `deleteOtherUsersRecordIs404` を開く。404 であることのほかに何を確かめているか（backend/CLAUDE.md の「テスト」）

<details><summary>解答</summary>

8. 相手のデータが**消えていない（変わっていない）**こと（`countByUserId` が 1 のまま、相手のトークンでは 200 で読める）。ステータスが 404 でも、実は消していた、ということがないように確かめる
</details>

---

## ハンズオン5. 写真を手でアップロードする（3章・4章・30分）

画面が裏でやっている「upload-url → S3 へ PUT → complete → 記録の保存」を、curl で1つずつ行う。
手元の PNG 画像を `sample.png` という名前でカレントディレクトリに置いておく。

**注意: 5-1 から 5-4 は10分以内に続けて行う。** ローカルの定期削除は「作成から10分たった、記録に紐づいていない写真」を消すので、時間がかかると、紐づける前の写真が消えて 5-4 が「選べない写真が含まれています」の 400 になる（それも 5-5 の動きの確認になる）。

### 5-1. アップロード URL をもらう
```bash
curl -s -w '\n%{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"contentType\":\"image/png\",\"size\":$(wc -c < sample.png)}" $API/api/photos/upload-url
```
レスポンスの `photoId` と `uploadUrl` を変数に入れる（URL は `&` を含むので必ず `'` で囲む）。
```bash
PHOTO_ID=返ったphotoId
UPLOAD_URL='返ったuploadUrl'
```
```bash
docker compose exec db psql -U sauna -d sauna -c "SELECT id, status, file_size, sauna_record_id, s3_key FROM sauna_photos ORDER BY id DESC LIMIT 3;"
```

**問い**
1. `uploadUrl` のクエリパラメーターの `X-Amz-Expires` と `X-Amz-SignedHeaders` の値は何か。それぞれ何を意味するか
2. DB の行の `status` は何か。この時点で S3 にファイルはあるか
3. `s3_key` は誰が決めたか。クライアントにキーを決めさせないのはなぜか

<details><summary>解答</summary>

1. `X-Amz-Expires=300`（5分で期限切れ。`ImageUploads.UPLOAD_URL_TTL`）、`X-Amz-SignedHeaders=content-type;host`（署名に含まれるヘッダーは Content-Type と Host だけ。**Content-Length は含まれない**）
2. `PENDING`。まだ PUT していないので S3 にファイルはない（「仮登録」）
3. サーバー（`PhotoService.createUploadUrl`、`users/{userId}/photos/{UUID}.png`）。クライアントに決めさせると、他人のプレフィックスや既存のキーを上書きされるおそれがある（decisions #61 の②）
</details>

### 5-2. S3 へ直接 PUT する
予想してから、上から順に実行する。
```bash
curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H 'Content-Type: image/jpeg' --data-binary @sample.png "$UPLOAD_URL"
```
```bash
curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H 'Content-Type: image/png' --data-binary @sample.png "$UPLOAD_URL"
```
```bash
docker compose run --rm --entrypoint aws s3-init --endpoint-url http://s3:9000 s3 ls s3://sauna-photos --recursive
```

**問い**
4. 1つ目と2つ目のステータスコードは何か。1つ目が失敗したのはなぜか
5. この PUT は Spring を通っているか。画像を Spring に通さないのはなぜか（decisions #2）
6. **【5章へ】** 画面のコード（`frontend/src/api/photos.ts` の `putToS3`）は、S3 への PUT に `apiFetch` を使わず、`Authorization` ヘッダーを付けていない。実は、ローカルの SeaweedFS は `Authorization: Bearer ...` を付けても PUT を受け付ける（このリポジトリで確かめた）。では本番の S3 ではどうなるか。ローカルで動いたから本番でも動く、と言えないのはなぜか

<details><summary>解答</summary>

4. 403（SignatureDoesNotMatch）と 200。Content-Type は署名に含まれているので、発行時（image/png）と違う Content-Type で送ると署名が合わない。これで「申告と違う形式のファイル」を S3 の入口で止められる
5. 通っていない。ブラウザ（ここでは curl）から S3 へ直接送っている。大きなファイルを Spring に通すと、Spring のメモリ・CPU・ネットワークを使い、タスクを増やす必要が出る。DB には S3 のキーだけを保存する
6. 本物の S3 は、URL の署名（クエリパラメーター）と `Authorization` ヘッダーの両方があると、認証方式が2つあるとして**エラー（400）**にする。S3 互換ストレージは AWS と同じ動きをするとは限らない（SeaweedFS は互換性の高いものを選んだが、完全ではない）。5章で本物の S3 を使い始めたら、アップロード・表示・削除を実際に一通り確かめる必要がある
</details>

### 5-3. 完了を伝える・サイズをごまかす
```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" $API/api/photos/$PHOTO_ID/complete
```
```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" $API/api/photos/$PHOTO_ID/complete
```
```bash
docker compose exec db psql -U sauna -d sauna -c "SELECT id, status, file_size FROM sauna_photos WHERE id = $PHOTO_ID;"
```
次に、**サイズを小さく申告して、11MB のファイルを送る**。
```bash
head -c 11000000 /dev/urandom > big.png
```
```bash
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"contentType":"image/png","size":1000}' $API/api/photos/upload-url
```
```bash
BIG_ID=返ったphotoId
BIG_URL='返ったuploadUrl'
```
```bash
curl -s -o /dev/null -w '%{http_code}\n' -X PUT -H 'Content-Type: image/png' --data-binary @big.png "$BIG_URL"
```
```bash
curl -s -w '\n%{http_code}\n' -X POST -H "Authorization: Bearer $TOKEN" $API/api/photos/$BIG_ID/complete
```
```bash
docker compose run --rm --entrypoint aws s3-init --endpoint-url http://s3:9000 s3 ls s3://sauna-photos --recursive
```

**問い**
7. complete を2回呼んだ結果は何か。2回目に何もしないのはなぜか
8. 11MB の PUT は成功したか。complete はどうなり、S3 の 11MB のファイルはどうなったか
9. upload-url で申告したサイズを信用しないのはなぜか（decisions #57）

<details><summary>解答</summary>

7. 2回とも 204。UPLOADED 済みなら何もしない（冪等）。通信が切れて画面が再送しても、エラーにならない。`file_size` は S3 の実物のサイズに更新されている
8. PUT は**成功する**（Content-Length は署名していないので、S3 は申告と違うサイズでも受け付ける）。complete は 400（`errors.file`「10MB以下のファイルを選んでください」）で、`PhotoService.complete()` が S3 から削除してから 400 を返すので、ファイルは消えている。行は PENDING のまま残り、定期削除で消える
9. 申告はクライアントがいくらでも偽れる。S3 に置かれた**実物**を `head`（HeadObject）で確かめるのが確実。プロフィール画像（4章、5MB）も同じ仕組み（decisions #61 の③）
</details>

### 5-4. 記録に紐づける → 消す
```bash
curl -s -w '\n%{http_code}\n' -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"saunaName\":\"テストの湯\",\"visitDay\":\"2026-12-01\",\"photoIds\":[$PHOTO_ID],\"saunaRoom\":4.5,\"coldBath\":4.0,\"relaxationArea\":3.5,\"overallScore\":4.2,\"favorite\":true}" \
  $API/api/sauna-records/$REC_ID
```
```bash
curl -s -H "Authorization: Bearer $TOKEN" "$API/api/sauna-records?sort=new&page=1"
```
`thumbnailUrl` をブラウザで開いて画像が見えることを確かめる。次に、PENDING の写真（`$BIG_ID`）を記録に入れようとする。
```bash
curl -s -w '\n%{http_code}\n' -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"saunaName\":\"テストの湯\",\"visitDay\":\"2026-12-01\",\"photoIds\":[$PHOTO_ID,$BIG_ID],\"saunaRoom\":4.5,\"coldBath\":4.0,\"relaxationArea\":3.5,\"overallScore\":4.2,\"favorite\":true}" \
  $API/api/sauna-records/$REC_ID
```
最後に記録を削除して、S3 を見る。
```bash
curl -s -o /dev/null -w '%{http_code}\n' -X DELETE -H "Authorization: Bearer $TOKEN" $API/api/sauna-records/$REC_ID
```
```bash
docker compose run --rm --entrypoint aws s3-init --endpoint-url http://s3:9000 s3 ls s3://sauna-photos --recursive
```

**問い**
10. `thumbnailUrl` の `X-Amz-Expires` は何秒か。DB に URL ではなくキーを保存しているのはなぜか（decisions #11）
11. PENDING の写真を含めた PUT はどうなったか。記録の内容は一部だけ変わったか
12. 記録を削除したら、S3 の写真はどうなったか。`SaunaRecordService.delete()` を読み、「S3 のキーを取る → 記録を消す → コミット後に S3 から消す」の順になっている理由を2つ答える

<details><summary>解答</summary>

10. 3600秒（1時間。`ImageUploads.VIEW_URL_TTL`）。署名付きURLは期限が切れるので、保存しておいても後で使えない。キーを保存し、表示のたびに URL を作る。画面は画像が読めないとき、期限切れの可能性があれば取り直す（`PhotoImage`・`useRefetchOnPhotoError`）
11. 400（`errors.photoIds`「アップロードが完了していない写真があります」）。記録は**何も変わらない**。`requireUsable()` を記録を変える前に呼んでいるので、400 のときに途中まで変わることがない
12. 消える。理由: ①写真の行は `ON DELETE CASCADE` で記録と一緒に消えるので、キーは**消す前に**取っておく必要がある。②S3 の削除は DB のロールバックで元に戻せないので、DB のコミットが確定してから消す（コミット前に消して、その後ロールバックされると、DB にはあるのに S3 にない写真ができる）。S3 の削除に失敗しても API は 204 で、ERROR ログに残る（孤立ファイル。decisions #60）
</details>

### 5-5. 使われなかった写真の定期削除
`$BIG_ID` の行（PENDING）は残っている。ローカルでは「1分ごと・作成から10分」で消える（compose.yaml の `PHOTO_CLEANUP_INTERVAL`・`PHOTO_CLEANUP_RETENTION`）。10分ほど待ってから見る。
```bash
docker compose logs backend | grep '使われなかった写真' | tail -3
```
```bash
docker compose exec db psql -U sauna -d sauna -c "SELECT id, status FROM sauna_photos WHERE id = $BIG_ID;"
```

**問い**
13. 行は消えたか。ログには何件と出たか
14. **【5章へ】** 本番では Spring のタスクが2つ（1a・1c）動くので、定期削除が同時に2回動くことがある。ロックやリーダー選出を使わずに安全なのはなぜか（`PhotoCleanupService` のコメント）

<details><summary>解答</summary>

13. 消えている。ログに「使われなかった写真を削除しました: 1件」が出る（ほかの回は 0件）
14. 削除が `DELETE ... RETURNING s3_key` の**1つの SQL 文**だから。2つのタスクが同時に実行しても、後から来た DELETE は先に消された行を飛ばすので、同じ行を2回処理しない。S3 の DeleteObject は存在しないキーでもエラーにならない。記録の作成と重なっても、PostgreSQL が更新された行の WHERE を評価し直すので、紐づいたばかりの写真は消さない
</details>

---

## ハンズオン6. 本番と同じイメージで動かす（0章・【5章へ】・25分）

```bash
docker compose --profile prod-like up -d --build
```
http://localhost:8081 でログインして、記録の一覧が表示されることを確かめる。

### 6-1. nginx の振る舞い
予想してから実行する。
```bash
for p in / /records /healthz /assets/nope.js /api/profile; do printf "%-18s " $p; curl -s -o /dev/null -w "%{http_code} %{content_type}\n" http://localhost:8081$p; done
```
```bash
curl -sI http://localhost:8081/ | grep -i -E 'cache-control|etag|last-modified'
```

**問い**
1. `/records` が 200 で HTML を返すのは、nginx.conf のどの設定のおかげか。これがないと何が起きるか
2. `/api/profile` は誰が 401 を返したか（`docker/alb/nginx.conf` を読む）。`frontend/nginx.conf` に `/api/` の設定がないのはなぜか（decisions #25）
3. `/assets/nope.js`（存在しない JS）が **200 の text/html** になる。デプロイの直後に、古い画面を開いたままの利用者がいるとき、なぜこれが問題になるか
4. `Cache-Control` ヘッダーはあったか。5章で `index.html` と `/assets/` にそれぞれどんなキャッシュを設定するか、理由と一緒に答える

<details><summary>解答</summary>

1. `try_files $uri /index.html;`。`/records` というファイルはないので、`index.html` を返し、ブラウザで React Router が画面を決める。これがないと、画面の URL で再読み込みしたときやブックマークから開いたときに 404 になる
2. backend-prod（Spring）。`alb` サービス（本番の ALB の代わり）が `/api/` を backend-prod に転送している。本番では ALB のリスナールールが `/api/*` を Spring に振り分けるので、nginx は `/api/` を受け取らない
3. デプロイでファイル名のハッシュが変わると、古い画面が読み込もうとする古い JS は存在しない。このとき 404 なら「読み込み失敗」と分かるが、200 の HTML が返ると、ブラウザは HTML を JS として実行しようとして分かりにくいエラーになる。5章では `/assets/` は `try_files $uri =404;` にする（穴埋め F17）
4. なかった（ETag と Last-Modified だけ）。`index.html` は `no-cache`（毎回サーバーに確認し、デプロイ後すぐに新しい JS のファイル名を知る）。`/assets/` のファイル名にはハッシュが入っていて、中身が変わればファイル名も変わるので、`max-age=31536000, immutable`（1年キャッシュ）にできる
</details>

### 6-2. 開発用と本番用のイメージの違い
```bash
docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}'
```
```bash
docker image ls | grep sauna-biyori
```
```bash
docker compose exec backend-prod id
```
```bash
docker compose exec backend-prod sh -c 'env | grep -E "^DB_|^S3_ACCESS"'
```

**問い**
5. `backend` と `backend-prod`、`frontend` と `frontend-prod` のメモリはそれぞれ何 MB くらいか。なぜこんなに違うか
6. `frontend-prod` のイメージが `frontend` よりずっと小さいのはなぜか（`frontend/Dockerfile` のステージを読む）
7. `backend-prod` が root ではなく UID 10001 で動いているのはなぜか
8. **【5章へ】** `backend-prod` の環境変数に DB のパスワードと S3 のアクセスキーが入っている。本番ではそれぞれどうするか

<details><summary>解答</summary>

5. このリポジトリで測った例: backend 約900MB／backend-prod 約350MB、frontend 約90MB／frontend-prod 約5MB。開発用は Gradle（デーモン）と DevTools の上で Spring を動かし、Vite の開発サーバーも Node で動くため。本番用は jar を JRE で実行するだけ、nginx は静的ファイルを返すだけ。Fargate のタスクのサイズは **prod イメージで測った値**を元に決める
6. マルチステージビルドで、Node・node_modules・ソースは `build` ステージにだけあり、`prod` ステージには nginx とビルド結果の `dist/` だけをコピーしているため
7. コンテナが乗っ取られたときの被害を小さくするため（最小権限）。prod はソースをマウントしないので、UID 1000 にそろえる必要もない
8. DB の認証情報は Secrets Manager に置き、タスク定義の `secrets` で渡す（タスク定義に平文で書かない。自動でローテーションされるので、Spring は認証エラーのときに新しい値を取り直す必要がある）。S3 のアクセスキーは使わず、**タスクロール**の一時的な認証情報を使う（`S3Config` は、キーが設定されていなければ `DefaultCredentialsProvider` を使う）
</details>

止める:
```bash
docker compose --profile prod-like stop alb backend-prod frontend-prod
```

---

## ハンズオン7. CI とブランチの保護（0章・【5章へ】・10分）

`.github/workflows/ci.yml` を読み、GitHub の Actions タブで最近の PR の実行結果を開く。

**問い**
1. CI のジョブは何個あり、それぞれ何をしているか
2. frontend・backend のジョブが `container:` で Node・Temurin のイメージを指定しているのはなぜか（decisions #49）
3. ジョブの `name:` を変えると、PR がマージできなくなる。なぜか
4. `docker` のジョブは `push: false` でイメージを作るだけ。何のために作っているか。5章ではここに何が加わるか
5. **【5章へ】** GitHub Actions から AWS（ECR への push、ECS の更新）を操作するとき、アクセスキーを GitHub の Secrets に保存しないで OIDC を使う。何がうれしいか

<details><summary>解答</summary>

1. 4つ（frontend の lint・型チェック・テスト、backend のテスト（PostgreSQL と SeaweedFS を services で起動）、infra の型チェック・テスト、Docker イメージ（prod ステージ）のビルド（frontend・backend の2つ））
2. ローカル（compose）と同じバージョンの中で実行して、バージョンの違いによる差をなくすため。タグは Dockerfile・compose.yaml とそろえる（CLAUDE.md のバージョン表）
3. main のルールセットが CI のジョブ名を**必須チェック**にしている。名前を変えると、必須のチェックがいつまでも届かず、マージできない。変えるときはルールセットも直す
4. prod ステージのビルドが壊れていないことを PR の時点で確かめるため。5章では、main へのマージでイメージを ECR に push し（タグはコミットの SHA）、dev の ECS を更新するワークフローが加わる（decisions #33）
5. 長期間有効なアクセスキーを保存しないので、漏れる心配がない。GitHub が発行する短命のトークンで、IAM ロールを一時的に引き受ける。ロールの信頼ポリシーで「このリポジトリの main ブランチ」「prod の Environment」のように、引き受けられる条件を絞れる
</details>

---

## ハンズオン8. 5章の地図を描く（【5章へ】・30分）

`docs/architecture.md` を読み、紙かテキストに次の2つを書く。

### 8-1. ローカルと AWS の対応表
左の列（ローカル）に対応する AWS のものを右の列に書く。

| ローカル（compose） | AWS |
|---|---|
| `frontend`（Vite の開発サーバー） | |
| `backend`（`./gradlew bootRun`） | |
| `db`（PostgreSQL のコンテナ） | |
| `s3`（SeaweedFS） | |
| `alb` サービス・Vite の proxy | |
| `.env` の `USER_POOL_ID` など | |
| `DB_PASSWORD` の環境変数 | |
| `S3_ACCESS_KEY`・`S3_SECRET_KEY` | |
| `docker/s3/cors.json` | |
| compose の `healthcheck` | |
| `ports:`（5173、8080 を公開） | |
| `docker compose logs` | |
| `docker compose exec` | |
| `docker compose up --build` | |

<details><summary>解答</summary>

| ローカル（compose） | AWS |
|---|---|
| `frontend`（Vite の開発サーバー） | ECS（Fargate）の nginx のサービス（prod ステージのイメージ。1a・1c に1つずつ） |
| `backend`（`./gradlew bootRun`） | ECS の Spring のサービス（prod ステージの jar。1a・1c に1つずつ） |
| `db`（PostgreSQL のコンテナ） | RDS for PostgreSQL（マルチAZ、DB 用のプライベートサブネット） |
| `s3`（SeaweedFS） | S3 の写真バケット（Block Public Access、RETAIN） |
| `alb` サービス・Vite の proxy | ALB のリスナールール（`/api/*` → JWT 検証 → Spring、`/*` → nginx）。TLS（ACM）と WAF も ALB に付く |
| `.env` の `USER_POOL_ID` など | frontend はビルド時に埋め込み、Spring はタスク定義の `environment`（公開されても問題ない値） |
| `DB_PASSWORD` の環境変数 | Secrets Manager（自動ローテーション）→ タスク定義の `secrets` |
| `S3_ACCESS_KEY`・`S3_SECRET_KEY` | なし。タスクロール（`users/*` への Get・Put・Delete だけ） |
| `docker/s3/cors.json` | CDK でバケットに設定する CORS（許可オリジンは本番のドメインだけ） |
| compose の `healthcheck` | ALB のターゲットグループのヘルスチェック（`/healthz`・`/actuator/health`）と、ECS のデプロイのサーキットブレーカー |
| `ports:`（5173、8080 を公開） | セキュリティグループ（ALB だけがインターネットから受け、nginx・Spring は ALB の SG からだけ受ける） |
| `docker compose logs` | CloudWatch Logs（awslogs。ログは標準出力に出す） |
| `docker compose exec` | ECS Exec（SSM 経由） |
| `docker compose up --build` | GitHub Actions がイメージを作って ECR に push し、ECS のサービスを更新する。インフラの変更は `cdk deploy` |
</details>

### 8-2. リクエストの道筋
本番で次の4つが起きたとき、通るもの（Route 53、ALB、WAF、nginx、Spring、RDS、S3、Cognito、NAT Gateway、S3 のゲートウェイ型エンドポイント）を順に書く。

1. ブラウザで `https://sauna.example.com/records` を開く（画面の HTML・JS を取る）
2. ログインする
3. 記録の一覧の API を呼ぶ
4. 一覧のサムネイルを表示する

<details><summary>解答</summary>

1. Route 53（DNS で ALB の名前を引く）→ ALB（WAF のルールで検査、TLS を終端）→ `/*` のルール → nginx のタスク → `index.html`（React Router が /records の画面を出す）。JS・CSS も同じ道で取る
2. ブラウザ → **Cognito**（Amplify が直接呼ぶ。ALB・Spring は通らない）→ アクセストークンを受け取る。続けて `ensureProfile()` が `GET /api/profile` を呼ぶ（3 と同じ道）
3. ブラウザ → Route 53 → ALB（WAF → `/api/*` のルールで **JWT を検証**。無効なら ALB が 401）→ Spring のタスク（Spring でも JWT を検証。JWKS は初回だけ **NAT Gateway** 経由で Cognito から取る）→ RDS → Spring がサムネイルの**署名付きURL**を作ってレスポンスに入れる（URL を作るだけで、S3 には通信しない）
4. ブラウザ → **S3**（署名付きURLで直接 GET。ALB・Spring は通らない）。Spring から S3 への通信（complete の HeadObject、削除）は、**S3 のゲートウェイ型エンドポイント**を通る（NAT のデータ処理料金がかからない）
</details>

**問い（8-2 を書いてから）**
1. NAT Gateway を 1a に1台しか置かない（decisions #16）。1a の障害で NAT が止まったとき、すでに動いている 1c の Spring で、困ることと困らないことを1つずつ挙げる
2. ECS のタスクを、パブリックサブネットに置いてパブリック IP を付ければ NAT は要らない。そうしないのはなぜか

<details><summary>解答</summary>

1. 困らないこと: API のリクエストの処理（ALB からの通信）、RDS への接続、S3 の操作（ゲートウェイ型エンドポイント経由）。困ること: タスクの新規起動（ECR の API・Secrets Manager に届かない）、CloudWatch Logs へのログの送信、ECS Exec、JWKS がまだ取れていない場合の JWT の検証。学習用・短期公開なので、これを許容してコストを優先している
2. インターネットから直接届く場所に置くことになり、守りがセキュリティグループだけになる。プライベートサブネットに置き、入口を ALB（WAF・TLS）に絞る。パブリック IPv4 アドレスは1つごとに料金もかかる
</details>
