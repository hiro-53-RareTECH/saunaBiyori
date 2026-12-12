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
- 外部キーには必ずインデックスを作る（PostgreSQLは自動で作らない）
- 列を削除・型変更するマイグレーションは、実行前に人間に確認する
