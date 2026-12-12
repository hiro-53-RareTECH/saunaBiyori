-- docs/er.md の全テーブル

CREATE TABLE users (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cognito_sub       UUID         NOT NULL UNIQUE,
    username          VARCHAR(50)  NOT NULL,
    profile_image_key VARCHAR(255) UNIQUE,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE sauna_records (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    sauna_name      VARCHAR(100) NOT NULL,
    visit_day       DATE         NOT NULL,
    sauna_room      NUMERIC(2,1) NOT NULL CHECK (sauna_room BETWEEN 1.0 AND 5.0),
    cold_bath       NUMERIC(2,1) NOT NULL CHECK (cold_bath BETWEEN 1.0 AND 5.0),
    relaxation_area NUMERIC(2,1) NOT NULL CHECK (relaxation_area BETWEEN 1.0 AND 5.0),
    overall_score   NUMERIC(2,1) NOT NULL CHECK (overall_score BETWEEN 1.0 AND 5.0),
    favorite        BOOLEAN      NOT NULL DEFAULT FALSE,
    feedback        VARCHAR(500),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- user_id の外部キーのインデックスを兼ねる（先頭列が user_id）
CREATE INDEX idx_sauna_records_user_id_visit_day ON sauna_records (user_id, visit_day);

CREATE TABLE sauna_photos (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    sauna_record_id BIGINT       REFERENCES sauna_records (id) ON DELETE CASCADE,
    s3_key          VARCHAR(255) NOT NULL UNIQUE,
    content_type    VARCHAR(50)  NOT NULL,
    file_size       INTEGER      NOT NULL CHECK (file_size <= 10485760),
    status          VARCHAR(20)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'UPLOADED')),
    sort_order      SMALLINT     NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 4),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_sauna_photos_sauna_record_id ON sauna_photos (sauna_record_id);
CREATE INDEX idx_sauna_photos_user_id ON sauna_photos (user_id);
CREATE INDEX idx_sauna_photos_status_created_at ON sauna_photos (status, created_at);
