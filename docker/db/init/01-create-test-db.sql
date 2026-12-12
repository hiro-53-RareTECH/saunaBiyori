-- 初回起動時（db-data ボリュームが空のとき）だけ実行される
-- 開発用DB sauna は POSTGRES_DB で作られる。ここではテスト用DB を作る
CREATE DATABASE sauna_test OWNER sauna;
