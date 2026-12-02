#!/usr/bin/env bash
# Push веток проекта в github.com/uezdtort-tech/sait.git (выделенный репозиторий).
#
# Использование (один раз за сессию shell):
#   GH_TOKEN=ghp_xxx scripts/git/push-sait.sh            # push main
#   GH_TOKEN=ghp_xxx scripts/git/push-sait.sh my-branch  # push другой ветки
#
# Токен:
#   - создаётся владельцем: GitHub -> Settings -> Developer settings ->
#     Personal access tokens (classic) -> scope `repo`;
#   - передаётся ТОЛЬКО через переменную окружения GH_TOKEN,
#     на диск не пишется, в git config не сохраняется.
#
# Условие: push = fast-forward от origin/main. Force-push скриптом запрещён
# (флаг --force игнорируется намеренно: защита от перезаписи истории).
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
REF="${1:-main}"
case "$REF" in
  --*|-*) echo "ОШИБКА: опции ($REF) не поддерживаются — только имя ветки или тега." >&2; exit 2 ;;
esac

if [[ -z "${GH_TOKEN:-}" ]]; then
  echo "ОШИБКА: переменная GH_TOKEN пуста." >&2
  echo "  Получите PAT (fine-grained: Contents:RW + Workflows:RW, доступ к sait) и запустите:" >&2
  echo "  GH_TOKEN=ghp_xxx scripts/git/push-sait.sh" >&2
  exit 1
fi

# Ветка или тег: определяем вид ссылки по локальному репозиторию.
# Релизный цикл: main — рабочая, релизы — аннотированные теги v*.*.* .
if git show-ref --verify -q "refs/heads/$REF"; then
  SPEC="refs/heads/$REF:refs/heads/$REF"
elif git show-ref --verify -q "refs/tags/$REF"; then
  SPEC="refs/tags/$REF:refs/tags/$REF"
else
  echo "ОШИБКА: '$REF' — не найдена ни ветка, ни тег локально." >&2
  exit 2
fi

# Временный credential-helper только на время этого процесса:
# подставляет токен из env, ничего не сохраняя в ~/.git-credentials.
git -c "credential.helper=!f() { printf 'username=x-access-token\npassword=%s\n' \"\$GH_TOKEN\"; }; f" \
  push origin "$SPEC"

echo "OK: $REF отправлен в github.com/uezdtort-tech/sait.git"
