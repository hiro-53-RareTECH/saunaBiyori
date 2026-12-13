---
name: add-feature
description: docs/roadmap.md の機能を1つ、DB・API・画面・テストまで縦切りで実装する手順。新しい画面やAPIを作るときに使う。
---

1. 最新の main から feature ブランチを作る（`git switch main && git pull && git switch -c feature/<内容>`。名前の付け方は docs/git-strategy.md）
2. `docs/roadmap.md` で対象の機能を確認し、`docs/api.md`・`docs/er.md`・`docs/screens.md` の該当箇所と、`docs/screens/` のスクリーンショットを読む
3. 仕様で決まっていない点や、仕様どうしの食い違いがあれば、実装を始める前に質問する
4. 計画を出す（変更するファイル、追加するAPI、テストの内容）。承認を待つ
5. 必要ならFlywayのマイグレーションを追加し、`docker compose restart backend`（起動時に適用）→ `docker compose exec -T db psql -U sauna sauna -c '\d テーブル名'` で docs/er.md と一致するか確認する
6. backend を実装し、テストを書く。テストでは正常系、入力エラー（400）、他人のデータ（404）を確かめる
7. `docker compose exec -T backend ./gradlew test` が通るまで直す
8. frontend を実装し（API を呼ぶ処理は `src/api/` に置く）、画面のテストを書く
9. `docker compose exec -T frontend npm run lint`、`npm run typecheck`、`npm test`（いずれも `docker compose exec -T frontend` で実行）が通るまで直す
10. `docker compose up -d --build` で起動し直し、http://localhost:5173 で動作を確認する手順を、人間がすぐ試せるように短く書く。起動方法を変えた場合は README.md も更新する
11. `docs/roadmap.md` のチェックを付け、仕様を変えた場合は docs も更新する
12. 動く単位でコミットし、変更内容の要約を報告する。push と PR 作成（本文は `.github/pull_request_template.md`）は、してよいか確認してから行う。マージは人間が行う
