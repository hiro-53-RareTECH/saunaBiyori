#!/usr/bin/env bash
# Claude が作業を終えようとしたときに実行される（Stop フック）。
# 変更があったディレクトリだけ、速い確認（型チェック・lint・コンパイル）を行う。
# 失敗したら exit 2 で Claude に差し戻す。エラー内容は stderr で Claude に渡る。
# テスト全体は時間がかかるので、ここでは実行しない（CLAUDE.md の指示で実行させる）。

cd "$CLAUDE_PROJECT_DIR" || exit 0

changed=$(git status --porcelain 2>/dev/null | awk '{print $2}')
[ -z "$changed" ] && exit 0

fail=0

# ひな形ができる前（package.json などがない間）は何もしない
if echo "$changed" | grep -q '^frontend/' && [ -f frontend/package.json ]; then
  (cd frontend && npm run --silent --if-present lint && npm run --silent --if-present typecheck) 1>&2 || fail=1
fi

if echo "$changed" | grep -q '^backend/' && [ -x backend/gradlew ]; then
  (cd backend && ./gradlew -q compileJava compileTestJava) 1>&2 || fail=1
fi

if echo "$changed" | grep -q '^infra/' && [ -f infra/tsconfig.json ]; then
  (cd infra && npx tsc --noEmit) 1>&2 || fail=1
fi

if [ "$fail" -ne 0 ]; then
  echo "確認コマンドが失敗しました。上のエラーを直してから終了してください。" 1>&2
  exit 2
fi
exit 0
