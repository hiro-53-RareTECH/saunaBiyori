---
paths:
  - "backend/src/main/resources/db/migration/**"
  - "backend/src/main/java/**/*Entity.java"
---

# DBマイグレーションのルール

- docs/er.md と一致させる。列を追加・変更したら docs/er.md も同じ変更で更新する
- 適用済みの `V*.sql` は編集しない。変更は新しい番号のファイルで行う
- 主キーは `BIGINT GENERATED ALWAYS AS IDENTITY`、日時は `TIMESTAMPTZ NOT NULL DEFAULT now()`
- 評価は `NUMERIC(2,1)` と `CHECK (列 BETWEEN 1.0 AND 5.0)`
- 外部キーには必ずインデックスを作る（PostgreSQLは自動で作らない）。複合インデックスの先頭列が外部キーなら、それで兼ねてよい（例: `sauna_records (user_id, visit_day)`）
- インデックス名は `idx_<テーブル>_<列>_<列>`（例: `idx_sauna_photos_status_created_at`）。UNIQUE・CHECK・外部キーの制約名は PostgreSQL の自動の名前のまま
- マイグレーションを書いたら `docker compose restart backend`（起動時に Flyway が適用）→ `docker compose exec db psql -U sauna sauna -c '\d テーブル名'` で docs/er.md と一致するか確認する
- 列を削除・型変更するマイグレーションは、実行前に人間に確認する
