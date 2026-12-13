# API仕様

- 認証関係（ログイン・新規登録・パスワード）は ReactからCognitoを直接呼ぶ（Amplify `aws-amplify/auth`）
- `/api/**` はすべて `Authorization: Bearer <Cognitoのアクセストークン>` が必要。無効なら 401（本番では ALB が、ローカルでは Spring が返す）。Spring が返す 401 も `{message}` の JSON
- users に行がない（プロフィール未作成の）ユーザーは、`/api/profile`（GET は 404、POST で作成）以外の API で 403
- 画面（nginx）と API（Spring）は ALB で同じドメインになるので、API に CORS の設定は不要
- エラーの形: `{ "message": "...", "errors": { "項目名": "メッセージ" } }`
- 日付は `YYYY-MM-DD`、日時は ISO 8601（タイムゾーン付き）
- 署名付きURL（画像の表示用）は1時間有効

## 認証（Cognito。Springには実装しない）

| 処理 | Amplifyの関数 | 入力 | 成功後 | 主なエラー |
|---|---|---|---|---|
| ログイン | signIn | email, password | GET /api/profile（404なら POST /api/profile）→ /records | NotAuthorizedException（認証失敗）、nextStep=CONFIRM_SIGN_UP なら /signup/confirm |
| 新規登録 | signUp | email, password, preferred_username | /signup/confirm?email= | UsernameExistsException（メール重複）、InvalidPasswordException |
| 登録確認 | confirmSignUp → autoSignIn | email, code | POST /api/profile → /records | CodeMismatchException、ExpiredCodeException |
| 確認コード再送 | resendSignUpCode | email | | LimitExceededException |
| パスワード再設定コード送信 | resetPassword | email | /new-password?email= | LimitExceededException。UserNotFoundException は成功として扱う（登録の有無を見せない。decisions #48） |
| パスワード再設定コード再送 | resetPassword（もう一度呼ぶ） | email | 表示を「再送信しました」に | LimitExceededException |
| 新しいパスワード設定 | confirmResetPassword | email, code, newPassword | （ログイン済みなら signOut）→ /completed-password | CodeMismatchException、ExpiredCodeException、InvalidPasswordException、LimitExceededException |
| メールアドレス変更 | updateUserAttributes → confirmUserAttribute | email → code | マイページ再表示 | CodeMismatchException |
| パスワード変更 | updatePassword | oldPassword, newPassword | | NotAuthorizedException（現在のパスワード違い） |
| ログアウト | signOut | | キャッシュ削除 → / | |

## プロフィール

| 処理 | メソッド・URL | リクエスト | レスポンス | 備考 |
|---|---|---|---|---|
| 作成 | POST /api/profile | {username} | 201 {id, username, profileImageUrl, totalCount}<br>400<br>409 作成済み | トークンの sub を cognito_sub に保存。username は Cognito の preferred_username。前後の空白（全角を含む）を取り除いてから1〜50文字かを確認し、取り除いた値を保存する |
| 取得 | GET /api/profile | | 200 {id, username, profileImageUrl, totalCount}<br>404 未作成 | email は返さない（画面は fetchUserAttributes で取得）。profileImageUrl は表示用の署名付きURL（1時間）で、画像がなければ null。totalCount は sauna_records の件数 |
| 編集 | PUT /api/profile | {username} | 200 {id, username, profileImageUrl}<br>400 | username は作成と同じルール（前後の空白を取り除いてから1〜50文字）。totalCount は返さない |
| 画像アップロードURL発行 | POST /api/profile/image/upload-url | {contentType, size} | 200 {key, uploadUrl}<br>400 | image/jpeg・image/png、5MBまで。key はサーバーが決める（`users/{自分のid}/profile/{UUID}.{jpg\|png}`）。DB には保存しない。uploadUrl は5分有効。ブラウザから S3 へ直接 PUT |
| 画像設定 | PUT /api/profile/image | {key} | 200 {profileImageUrl}<br>400 | key が `users/{自分のid}/profile/{UUID}.{jpg\|png}` の形か（違えば `errors.key`）、S3 に存在するか、S3 上の実物のサイズ（5MB以下）と Content-Type（キーの拡張子と一致）を確認（違えば `errors.file`。サイズ・形式違いは S3 から削除）。設定中と同じ key なら何もしない。古い画像は DB のコミット後に S3 から削除し、失敗してもエラーにせず ERROR ログにキーを出す。設定されなかった画像は S3 に残る（docs/decisions.md #62） |
| 画像削除 | DELETE /api/profile/image | | 204 | profile_image_key を NULL にし、S3 からはコミット後に削除（失敗は ERROR ログだけ）。画像がなくても 204 |

## サウナ記録

記録のレスポンス（`Record`）:
`{id, saunaName, visitDay, photos: [{id, url}], saunaRoom, coldBath, relaxationArea, overallScore, favorite, feedback}`
（photos は sort_order 順。先頭がサムネイル。url は署名付き）

| 処理 | メソッド・URL | リクエスト | レスポンス | 備考 |
|---|---|---|---|---|
| 一覧 | GET /api/sauna-records?sort=new&page=1 | sort: new／old／rating／favorite（既定 new）、page: 1始まり | 200 {records: [{id, saunaName, visitDay, thumbnailUrl, saunaRoom, coldBath, relaxationArea, overallScore, favorite, feedback}], page, size, totalElements, totalPages} | 1ページ6件。thumbnailUrl は写真がなければ null。並び: new=visit_day desc, id desc／old=visit_day asc, id asc／rating=overall_score desc, id desc／favorite=favorite desc, visit_day desc, id desc。page が最後のページより大きいときは最後のページを返す（レスポンスの page は実際に返したページ）。0件なら page=1・totalPages=0。決めていない sort・page < 1 は 400 |
| 取得 | GET /api/sauna-records/{id} | | 200 Record<br>404 | 他人の記録・存在しない記録は404 |
| 作成 | POST /api/sauna-records | {saunaName, visitDay, photoIds, saunaRoom, coldBath, relaxationArea, overallScore, favorite, feedback} | 201 Record<br>400 | 下の入力ルール参照 |
| 編集 | PUT /api/sauna-records/{id} | 作成と同じ | 200 Record<br>400 / 404 | photoIds から外れた写真は DB と S3 から削除（S3 は DB のコミット後） |
| 削除 | DELETE /api/sauna-records/{id} | | 204 / 404 | 写真の行は ON DELETE CASCADE。S3 のオブジェクトは、先にキーを取得しておき DB のコミット後に削除する。S3 の削除に失敗しても 204（記録 id と残ったキーを ERROR ログに出す。DB の行はもうないので孤立ファイルとして残る。docs/decisions.md #60） |
| お気に入り登録 | PUT /api/sauna-records/{id}/favorite | | 204 / 404 | 何度呼んでも同じ結果 |
| お気に入り解除 | DELETE /api/sauna-records/{id}/favorite | | 204 / 404 | 同上 |

入力ルール:
- saunaName: 必須、1〜100文字
- visitDay: 必須、未来日は不可
- photoIds: 0〜5件、重複・null は不可。自分の写真で status=UPLOADED、かつ他の記録に紐づいていないもの（編集時はこの記録のものも可）。並び順がそのまま sort_order（0〜4）。違反は 400（`errors.photoIds`）で、記録は作成・変更されない
- saunaRoom / coldBath / relaxationArea / overallScore: 必須、1.0〜5.0、0.1刻み
- favorite: 必須
- feedback: 任意、500文字まで

## 写真

| 処理 | メソッド・URL | リクエスト | レスポンス | 備考 |
|---|---|---|---|---|
| アップロードURL発行 | POST /api/photos/upload-url | {contentType, size} | 201 {photoId, uploadUrl} | image/jpeg・image/png、10MBまで。PENDING で仮登録。uploadUrl は5分有効。ブラウザから S3 へ直接 PUT |
| アップロード完了 | POST /api/photos/{id}/complete | | 204<br>400 ファイルなし・サイズ超過・Content-Type 違い<br>404 | S3 の HeadObject で存在・サイズ・Content-Type（発行時と同じか）を確認して UPLOADED にし、file_size を実際のサイズにする。サイズ超過・Content-Type 違いは S3 のオブジェクトを削除してから 400（行は PENDING のまま）。UPLOADED 済みなら何もせず 204。他人の写真は 404 |

使われなかった写真（PENDING のまま、または sauna_record_id が NULL のまま、作成から24時間経過）は、定期処理（1日1回）で DB と S3 から削除する。間隔と「24時間」は設定（`app.photo-cleanup.*`）で変えられる（docs/decisions.md #60）。

ブラウザ側の手順:
1. ファイル選択時に `POST /api/photos/upload-url` → `{photoId, uploadUrl}`
2. `fetch(uploadUrl, {method: "PUT", headers: {"Content-Type": file.type}, body: file})`（S3へ直接。Authorization は付けない）
3. `POST /api/photos/{id}/complete`
4. 記録の投稿・更新時に `photoIds`（表示順。先頭がサムネイル）を送る
