---
name: add-feature
description: docs/roadmap.md の機能を1つ、DB・API・画面・テストまで縦切りで実装する手順。新しい画面やAPIを作るときに使う。
---

1. `docs/roadmap.md` で対象の機能を確認し、`docs/api.md`・`docs/er.md`・`docs/screens.md` の該当箇所と、`docs/screens/` のスクリーンショットを読む
2. 仕様で決まっていない点や、仕様どうしの食い違いがあれば、実装を始める前に質問する
3. 計画を出す（変更するファイル、追加するAPI、テストの内容）。承認を待つ
4. 必要ならFlywayのマイグレーションを追加する
5. backend：DTO → Service → Controller → テスト（正常系、入力エラー400、他人のデータ404）
6. `cd backend && ./gradlew test` が通るまで直す
7. frontend：`src/api/` の関数 → 画面 → テスト
8. `cd frontend && npm run lint && npm run typecheck && npm test` が通るまで直す
9. 画面をブラウザで開いて動作を確認する手順を、人間向けに3〜5行で書く
10. `docs/roadmap.md` のチェックを付け、仕様を変えた場合は docs も更新する
11. 変更内容の要約を報告する（コミットは指示があるまでしない）
