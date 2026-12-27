# 画面一覧と画面遷移

デザインのスクリーンショットは `docs/screens/<画面ID>.png`。見た目はこれに合わせる。
基準の幅はスマホ（390px）。フォントは Zen Maru Gothic（見出し）と Zen Kaku Gothic New（本文）。

## 認証前

| 画面ID | 画面名 | URL | 主な操作 → 遷移先 |
|---|---|---|---|
| Start | スタート | / | ログイン → /login、新規登録 → /signup |
| Login | ログイン | /login | ログイン成功 → /records、パスワードを忘れた → /password-reset、新規登録 → /signup |
| SignUp | 新規登録 | /signup | 登録 → /signup/confirm |
| SignUpConfirm | 確認コード入力（新規登録） | /signup/confirm?email= | 確認 → /records、コード再送 |
| PasswordReset | パスワード再設定 | /password-reset | コード送信 → /new-password |
| NewPassword | 新しいパスワード設定 | /new-password?email= | 変更 → /completed-password、コード再送 |
| PasswordChanged | パスワード再設定完了 | /completed-password | ログイン画面へ → /login |

## 認証後（未ログインなら /login へ）

| 画面ID | 画面名 | URL | 使うAPI | 主な操作 → 遷移先 |
|---|---|---|---|---|
| RecordList | サウナ記録一覧 | /records?sort=&page= | GET /api/sauna-records、お気に入り、削除 | カード → /records/{id}、＋ → /records/new、鉛筆 → /records/{id}/edit、人のアイコン → /mypage |
| RecordForm | サウナ記録作成・編集 | /records/new、/records/{id}/edit | 写真関連、POST・PUT /api/sauna-records、（編集時）GET /api/sauna-records/{id} | 投稿・更新 → /records/{id}、× → 前の画面（下の補足参照） |
| RecordDetail | サウナ記録閲覧 | /records/{id} | GET /api/sauna-records/{id}、お気に入り、削除 | 編集 → /records/{id}/edit、削除OK → /records |
| MyPage | マイページ | /mypage | GET・PUT /api/profile、プロフィール画像、Cognito（メール・パスワード変更、ログアウト） | ログアウト → / |

## 画面共通の振る舞い（2章で決めた。3章以降の画面も守る）
- まだ作っていない機能のボタンも、デザインどおりに置いて「押せない／表示だけ」にする（decisions #52・#54）
- 作成・更新・削除のあとは、移動先へ履歴を置き換えて移動する（戻るで送信済みのフォームや削除済みのデータを開かない。#52・#55）
- 取り消せない操作は `components/ConfirmDialog` で確認してから行う（キャンセルにフォーカス、失敗はダイアログ内に表示。#55）
- 他人のデータ・存在しないデータ（404）は「見つかりません」の表示（記録は `components/RecordNotFound`）。削除・切り替えで 404 が返ったら、削除済みとして扱いエラーは出さない（#55・#56）
- お気に入りのような小さな切り替えは結果を待たずに表示を変え、失敗したら元に戻してエラーを出す（#56）
- サーバーのエラーは `components/FormAlert` に「〇〇できませんでした。時間をおいてもう一度お試しください」の形で出す
- 画像（写真・プロフィール画像）は選んだらすぐアップロードし、形式・サイズは送る前に画面でも確認する。アップロード中は保存を押せない。署名付きURLの画像は期限切れなら取り直す（#58・#59・#61）
- 「今日」は日本時間（#51）。URL のクエリが不正なら既定値として扱い、範囲外のページは API が最後のページに丸める（#53）

## 画面ごとの補足
- RecordForm: 作成と編集で同じ画面。編集時は見出しを「サウナ記録を編集」、ボタンを「更新する」にする
- RecordForm: 評価は1.0〜5.0のスライダー（0.1刻み）。写真は最大5枚で、1枚目がサムネイル
- RecordForm: 写真は選んだらすぐアップロードする（jpg・png・10MB以下を先に画面で確認）。アップロード中は枠に表示を出し、終わるまで投稿・更新を押せない。失敗した枠はエラー表示で、送らない。写真を押すとメニュー（「サムネイルにする」＝先頭へ移す、「削除」＝画面から外すだけ）。編集時は保存済みの写真を署名付きURLで表示（docs/decisions.md #58）
- RecordForm: × は前の画面に戻る（`navigate(-1)`）。URLを直接開いたなど戻る履歴がない場合は、編集なら /records/{id}、作成なら /records へ移動する
- RecordList: カードの写真は thumbnailUrl（1枚目の写真）。写真がなければプレースホルダー
- RecordDetail: 写真は横スクロールで切り替え、下の点で何枚目かを表す（2枚以上のとき。点を押しても切り替わる）。写真がなければプレースホルダー。写真の下端に施設名などの内容を重ねず、写真は下端まで表示する（デザインの png は重ねているが、写真が隠れるので変えた。docs/decisions.md #64）
- SignUp / NewPassword / MyPage: 新しいパスワードは8文字以上に加えて、日付（生年月日）・同じ文字のくり返しや連続した並び・よく使われるもの・メールアドレスの @ より前やユーザー名を含むものを画面で断る（`src/lib/password.ts`。docs/decisions.md #64）
- 写真の画像（一覧・閲覧・編集）は署名付きURL（1時間）。開いたまま期限が切れて読めなければ取り直す（docs/decisions.md #59）
- RecordList: 並び替えチップ（新しい順・古い順・評価が高い順・お気に入り優先）。並びを変えたら1ページ目へ
- RecordList / RecordDetail: 削除は確認ダイアログ（「本当に削除しますか？」）を出してから
- MyPage: アイコンを押すとファイル選択。メールアドレスを変えると確認コード入力欄を表示
- PasswordReset / NewPassword / PasswordChanged: ログイン済みでも開ける（ガードなし）。登録されていないメールアドレスでも、登録済みと同じく NewPassword へ進む（docs/decisions.md #48）
- NewPassword: email のクエリがなければ PasswordReset へ戻す。新しいパスワード（確認用）の一致は画面でチェックする。ログイン済みで変更した場合は、ログアウトしてから PasswordChanged へ

## ボタンごとの遷移（デザインのリンク設定から作成）

「（同じ画面）」は画面を移動せず、その場で表示が変わる操作。

| 画面ID | 操作する部品 | 遷移先・動作 |
|---|---|---|
| Start | 「ログイン」ボタン | Login |
| Start | 「新規登録」ボタン | SignUp |
| Login | 左上の戻る | Start |
| Login | パスワード欄の目のアイコン | （同じ画面）パスワードの表示・非表示 |
| Login | 「パスワードをお忘れですか？」 | PasswordReset |
| Login | 「ログイン」ボタン | 成功 → RecordList（未確認ユーザー → SignUpConfirm） |
| Login | 下部の「新規登録」 | SignUp |
| SignUp | 左上の戻る | Start |
| SignUp | 「新規登録」ボタン | SignUpConfirm |
| SignUp | 下部の「ログイン」 | Login |
| SignUpConfirm | 左上の戻る | SignUp |
| SignUpConfirm | 「確認して登録を完了」ボタン | RecordList |
| SignUpConfirm | 「コードを再送信」 | （同じ画面）表示が「再送信しました」に変わる |
| PasswordReset | 左上の戻る | Login |
| PasswordReset | 「確認コードを送信」ボタン | NewPassword |
| NewPassword | 左上の戻る | PasswordReset |
| NewPassword | 「コードを再送信」 | （同じ画面）表示が「再送信しました」に変わる |
| NewPassword | 「パスワードを変更する」ボタン | PasswordChanged |
| PasswordChanged | 「ログイン画面へ戻る」ボタン | Login |
| RecordList | 右上の人のアイコン | MyPage |
| RecordList | 並び替えチップ | （同じ画面）並び順を変え、1ページ目に戻る |
| RecordList | 記録のカード | RecordDetail |
| RecordList | カードのハート | （同じ画面）お気に入りの登録・解除 |
| RecordList | カードの鉛筆 | RecordForm（編集） |
| RecordList | カードのゴミ箱 | （同じ画面）確認ダイアログ → OK で削除して一覧を再取得 / キャンセルで閉じる |
| RecordList | ページ番号 | （同じ画面）ページを切り替え |
| RecordList | 右下の＋ボタン | RecordForm（作成） |
| RecordForm | 左上の× | 前の画面（閲覧画面から開いたら RecordDetail、一覧から開いたら RecordList）。入力内容は保存しない |
| RecordForm | 写真の＋ | （同じ画面）ファイル選択 → アップロード |
| RecordForm | 評価のスライダー | （同じ画面）値を変更（1.0〜5.0、0.1刻み） |
| RecordForm | お気に入りのハート | （同じ画面）登録・解除（保存時に送る） |
| RecordForm | 「投稿する」ボタン（編集時は「更新する」） | RecordDetail |
| RecordDetail | 左上の戻る | RecordList |
| RecordDetail | 右上のハート | （同じ画面）お気に入りの登録・解除 |
| RecordDetail | 写真の横スクロール | （同じ画面）写真の切り替え |
| RecordDetail | 「編集する」ボタン | RecordForm（編集） |
| RecordDetail | 「削除する」ボタン | （同じ画面）確認ダイアログ → OK で削除して RecordList / キャンセルで閉じる |
| MyPage | 左上の戻る | RecordList |
| MyPage | アイコン、「画像を設定」「画像を変更」 | （同じ画面）ファイル選択 → プロフィール画像を設定 |
| MyPage | 「画像を削除」 | （同じ画面）頭文字の表示に戻る |
| MyPage | 「プロフィールを保存」ボタン | （同じ画面）メールアドレスを変えた場合は確認コードの入力欄を表示 |
| MyPage | 「メールアドレスを確認する」ボタン | （同じ画面）確認コード入力欄を閉じる |
| MyPage | 「パスワードを変更する」ボタン | （同じ画面）変更結果を表示 |
| MyPage | 「ログアウト」ボタン | Start |
