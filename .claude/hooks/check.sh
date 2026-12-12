#!/usr/bin/env bash
# Claude が作業を終えようとしたときに実行される（Stop フック）。
# 変更があったディレクトリだけ、速い確認（lint・型チェック・コンパイル）をコンテナ内で行う。
# 失敗したら exit 2 で Claude に差し戻す。エラー内容は stderr で Claude に渡る。
# テスト全体は時間がかかるので、ここでは実行しない（CLAUDE.md の指示で実行させる）。

cd "$CLAUDE_PROJECT_DIR" || exit 0

changed=$(git status --porcelain 2>/dev/null | awk '{print $NF}')
[ -z "$changed" ] && exit 0

# コンテナ内でコマンドを実行する。起動中なら exec、止まっていれば一時的に run する
in_container() {
  local svc="$1"; shift
  if docker compose ps --status running --services 2>/dev/null | grep -qx "$svc"; then
    docker compose exec -T "$svc" "$@"
  else
    docker compose run --rm --no-deps -T "$svc" "$@"
  fi
}

# compose.yaml や Dockerfile ができる前は何もしない
[ -f compose.yaml ] || [ -f docker-compose.yml ] || exit 0
command -v docker >/dev/null 2>&1 || { echo "docker が見つからないため確認をスキップしました" 1>&2; exit 0; }

fail=0

if echo "$changed" | grep -q '^frontend/' && [ -f frontend/package.json ]; then
  (in_container frontend npm run --silent --if-present lint && \
   in_container frontend npm run --silent --if-present typecheck) 1>&2 || fail=1
fi

if echo "$changed" | grep -q '^backend/' && [ -f backend/gradlew ]; then
  # 起動中（healthy になる前）の backend では bootRun が依存ライブラリをダウンロードしている。
  # ここで gradlew を動かすと Gradle のキャッシュのロックを取り合い、bootRun が失敗するのでスキップする
  backend_id=$(docker compose ps -q backend 2>/dev/null)
  backend_health=""
  [ -n "$backend_id" ] && backend_health=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$backend_id" 2>/dev/null)
  if [ "$backend_health" = "starting" ]; then
    echo "backend が起動中（healthy になる前）のため、backend の確認をスキップしました" 1>&2
  else
    in_container backend ./gradlew -q compileJava compileTestJava 1>&2 || fail=1
  fi
fi

if echo "$changed" | grep -q '^infra/' && [ -f infra/tsconfig.json ]; then
  (cd infra && npx tsc --noEmit) 1>&2 || fail=1
fi

if [ "$fail" -ne 0 ]; then
  echo "確認コマンドが失敗しました。上のエラーを直してから終了してください。" 1>&2
  exit 2
fi
exit 0
