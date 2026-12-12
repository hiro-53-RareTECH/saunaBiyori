# テーブル定義（PostgreSQL）

図は `docs/er/sauna_er.drawio`。このファイルの内容が正。

## users
| 列 | 型 | 制約 |
|---|---|---|
| id | BIGINT | PK, GENERATED ALWAYS AS IDENTITY |
| cognito_sub | UUID | NOT NULL, UNIQUE |
| username | VARCHAR(50) | NOT NULL |
| profile_image_key | VARCHAR(255) | NULL可, UNIQUE |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

メールアドレスとパスワードは Cognito が管理し、DBには持たない。

## sauna_records
| 列 | 型 | 制約 |
|---|---|---|
| id | BIGINT | PK, GENERATED ALWAYS AS IDENTITY |
| user_id | BIGINT | NOT NULL, FK → users.id ON DELETE CASCADE |
| sauna_name | VARCHAR(100) | NOT NULL |
| visit_day | DATE | NOT NULL |
| sauna_room | NUMERIC(2,1) | NOT NULL, CHECK (BETWEEN 1.0 AND 5.0) |
| cold_bath | NUMERIC(2,1) | NOT NULL, CHECK (BETWEEN 1.0 AND 5.0) |
| relaxation_area | NUMERIC(2,1) | NOT NULL, CHECK (BETWEEN 1.0 AND 5.0) |
| overall_score | NUMERIC(2,1) | NOT NULL, CHECK (BETWEEN 1.0 AND 5.0) |
| favorite | BOOLEAN | NOT NULL, DEFAULT FALSE |
| feedback | VARCHAR(500) | NULL可 |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

インデックス: (user_id, visit_day)

## sauna_photos
| 列 | 型 | 制約 |
|---|---|---|
| id | BIGINT | PK, GENERATED ALWAYS AS IDENTITY |
| user_id | BIGINT | NOT NULL, FK → users.id ON DELETE CASCADE |
| sauna_record_id | BIGINT | NULL可（投稿前は NULL）, FK → sauna_records.id ON DELETE CASCADE |
| s3_key | VARCHAR(255) | NOT NULL, UNIQUE |
| content_type | VARCHAR(50) | NOT NULL |
| file_size | INTEGER | NOT NULL, CHECK (file_size <= 10485760) |
| status | VARCHAR(20) | NOT NULL, DEFAULT 'PENDING', CHECK (status IN ('PENDING', 'UPLOADED')) |
| sort_order | SMALLINT | NOT NULL, DEFAULT 0, CHECK (BETWEEN 0 AND 4) |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT now() |

インデックス: (sauna_record_id)、(user_id)、(status, created_at)

- サムネイルは sort_order = 0 の写真
- 1件の記録につき写真は最大5枚（アプリで確認）
- 総記録数（マイページの totalCount）は COUNT で集計し、列は持たない
