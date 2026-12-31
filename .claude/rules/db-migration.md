---
paths:
  - "backend/src/main/resources/db/migration/**"
  - "backend/src/main/java/**/*Entity.java"
---

# DBマイグレーションのルール

- 型・制約は docs/er.md が正。列を追加・変更したら docs/er.md も同じ変更で更新する
- 適用済みの `V*.sql` は編集しない。変更は新しい番号のファイルで行う
- 外部キーには必ずインデックスを作る（PostgreSQLは自動で作らない）。複合インデックスの先頭列が外部キーなら、それで兼ねてよい
- インデックス名は `idx_<テーブル>_<列>_<列>`。UNIQUE・CHECK・外部キーの制約名は PostgreSQL の自動の名前のまま
- 1つ前のバージョンのアプリでも動く形にする（列の追加を先に、使わなくなった列の削除は次のリリースで）。デプロイを元に戻しても DB は戻らないため（docs/operations.md「元に戻す」）
- 列を削除・型変更するマイグレーションは、実行前に人間に確認する
