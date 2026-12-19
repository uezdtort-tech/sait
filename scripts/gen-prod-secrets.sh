#!/usr/bin/env bash
# ============================================================================
# scripts/gen-prod-secrets.sh — генерация прод-секретов Conditera (Task 3-b)
#
# Что делает:
#   читает .env.production.example из корня репозитория и записывает
#   .env.production.generated (права 600) в КОРЕНЬ проекта:
#     - несекретные ключи копируются из шаблона КАК ЕСТЬ (плейсхолдеры);
#     - для секретного подмножества генерируются криптостойкие значения
#       через openssl rand (см. список ниже);
#     - NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY НЕ
#       генерируются (ключи поставляет Supabase runtime) — остаются
#       плейсхолдерами с комментарием;
#     - VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY: делается попытка генерации
#       EC P-256 через openssl с извлечением raw-координат в base64url
#       (формат Web Push VAPID); при неудаче — плейсхолдер с инструкцией.
#
# Гарантии:
#   - значения секретов НИКОГДА не печатаются в stdout/stderr — только
#     перечень ИМЁН ключей;
#   - запись атомарная (временный файл + mv), права 600, umask 077;
#   - в шапке файла — предупреждение «не коммитить» + дата генерации;
#   - повторный запуск существующий файл НЕ перезаписывает (защита от
#     случайной перегенерации действующих секретов; обход: FORCE=1).
#
# Использование (Git Bash / Linux / WSL, openssl обязателен):
#   bash scripts/gen-prod-secrets.sh            # создать файл
#   FORCE=1 bash scripts/gen-prod-secrets.sh    # перегенерировать все секреты
#
# После генерации: заполнить плейсхолдеры интеграций и скопировать файл
# в .env.production (он тоже игнорируется .gitignore).
# ============================================================================
set -eu
umask 077
LC_ALL=C
export LC_ALL

# --- Пути (скрипт можно запускать из любого каталога) -----------------------
SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
ROOT_DIR=$(dirname -- "$SCRIPT_DIR")
EXAMPLE_FILE="$ROOT_DIR/.env.production.example"
OUTPUT_FILE="$ROOT_DIR/.env.production.generated"

# Регенерация разрешается только явно: FORCE=1 в окружении или первый аргумент --force
case ${FORCE:-0} in
  1|true) FORCE=1 ;;
  *) FORCE=0 ;;
esac
if [ "${1:-}" = "--force" ]; then
  FORCE=1
fi

die() {
  printf '[gen-prod-secrets] ОШИБКА: %s\n' "$1" >&2
  exit "${2:-1}"
}
info() { printf '[gen-prod-secrets] %s\n' "$1"; }

[ -r "$EXAMPLE_FILE" ] || \
  die "не найден шаблон $EXAMPLE_FILE — проверьте, что скрипт лежит в scripts/ репозитория" 2

if [ -f "$OUTPUT_FILE" ] && [ "$FORCE" -ne 1 ]; then
  die "$OUTPUT_FILE уже существует: перегенерация заменит ВСЕ секреты (сессии/2FA слетят, обновите .env.production и перезапустите сервисы). Для явной регенерации: FORCE=1 bash scripts/gen-prod-secrets.sh" 3
fi

command -v openssl >/dev/null 2>&1 || die "openssl не найден — установите его (в Git Bash он входит в поставку)"
command -v tr >/dev/null 2>&1 || die "tr не найден"

# --- Генераторы (значения только в переменных, НЕ печатаются) ---------------
gen_hex() { openssl rand -hex "$1"; }                       # $1 байт -> 2*$1 hex-символов
gen_b64() { openssl rand -base64 "$1" | tr -d '\r\n'; }       # $1 байт -> base64

gen_alnum() {
  # Пароль из A-Za-z0-9 (безопасен в URL и YAML; минимум $1 символов)
  _want=$1
  _acc=
  while [ "${#_acc}" -lt "$_want" ]; do
    _acc="$_acc$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9')"
  done
  printf '%.*s' "$_want" "$_acc"
}

hex_to_b64url() {
  # hex (чётной длины) -> base64url без паддинга; без xxd/python:
  # sed превращает пары hex в \xHH-эскейпы, встроенный printf bash
  # выводит сырые байты, затем base64 + транслитерация в base64url.
  _hex=$1
  _fmt=$(printf '%s' "$_hex" | sed 's/../\\x&/g')
  printf "$_fmt" | base64 | tr '+/' '-_' | tr -d '=\n'
}

# --- VAPID (EC P-256 -> raw-координаты -> base64url) -------------------------
VAPID_MODE=placeholder
V_VAPID_PUBLIC_KEY=
V_VAPID_PRIVATE_KEY=

gen_vapid() {
  command -v base64 >/dev/null 2>&1 || return 1
  command -v awk >/dev/null 2>&1 || return 1
  command -v sed >/dev/null 2>&1 || return 1
  command -v mktemp >/dev/null 2>&1 || return 1
  _vdir=$(mktemp -d "${TMPDIR:-/tmp}/conditera-vapid.XXXXXX" 2>/dev/null) || return 1
  chmod 700 "$_vdir" 2>/dev/null || true
  _pem="$_vdir/vapid.pem"
  if ! openssl ecparam -name prime256v1 -genkey -noout -out "$_pem" 2>/dev/null; then
    rm -rf "$_vdir"
    return 1
  fi
  _priv=$(openssl ec -in "$_pem" -text -noout 2>/dev/null \
          | awk '/priv:/{p=1;next} /pub:/{p=0} p' | tr -d ' :\n') || _priv=
  _pub=$(openssl ec -in "$_pem" -text -noout 2>/dev/null \
         | awk '/pub:/{p=1;next} /NIST CURVE|ASN1 OID/{p=0} p' | tr -d ' :\n') || _pub=
  rm -rf "$_vdir"
  # Некоторые сборки openssl дополняют скаляр ведущим нулевым байтом (33 байта)
  case ${_priv} in
    00*) [ "${#_priv}" -eq 66 ] && _priv=${_priv#00} ;;
  esac
  # приватный ключ: 32 байта (64 hex); публичный: несжатая точка P-256
  # (65 байт = 130 hex, префикс 04) — именно её ждёт web-push
  [ "${#_priv}" -eq 64 ] || return 1
  [ "${#_pub}" -eq 130 ] || return 1
  case ${_pub} in
    04*) : ;;
    *) return 1 ;;
  esac
  _pubb64=$(hex_to_b64url "$_pub") || return 1
  _privb64=$(hex_to_b64url "$_priv") || return 1
  [ -n "$_pubb64" ] && [ -n "$_privb64" ] || return 1
  V_VAPID_PUBLIC_KEY=$_pubb64
  V_VAPID_PRIVATE_KEY=$_privb64
  return 0
}

if gen_vapid; then
  VAPID_MODE=generated
fi

# --- Генерация обязательного секретного подмножества -------------------------
V_JWT_SECRET=$(gen_b64 48)                 # 48 байт -> 64 симв. base64 (требование: 48+ байт)
V_JWT_REFRESH_SECRET=$(gen_b64 48)         # отдельный секрет refresh-токенов (НЕ копия)
V_TFA_ENCRYPTION_KEY=$(gen_hex 32)         # 64 hex
V_IP_HASH_SALT=$(gen_hex 16)               # 32 hex
V_CRON_SECRET=$(gen_hex 16)                # 32 hex
V_BOT_SECRET=$(gen_hex 16)                 # 32 hex
V_TELEGRAM_WEBHOOK_SECRET=$(gen_hex 16)    # 32 hex
V_MAILGUN_SIGNING_KEY=$(gen_hex 16)        # 32 hex
V_SENDGRID_WEBHOOK_KEY=$(gen_hex 16)       # 32 hex
V_SIMPLEX_BRIDGE_API_KEY=$(gen_hex 16)     # 32 hex
V_MEILI_MASTER_KEY=$(gen_hex 16)           # 32 hex
V_POSTGRES_PASSWORD=$(gen_alnum 32)        # 24+ alnum (безопасно в DATABASE_URL)

# Контроль непустоты и ожидаемых длин (до записи файла; значения не печатаются)
for _pair in "V_JWT_SECRET:64" "V_JWT_REFRESH_SECRET:64"; do
  _name=${_pair%%:*}
  _len=${_pair#*:}
  _val=$(eval "printf '%s' \"\${$_name}\"")
  [ "${#_val}" -eq "$_len" ] || die "секрет $_name получен неверной длины (${#_val} вместо $_len) — проверьте openssl" 4
done
for _pair in \
  "V_TFA_ENCRYPTION_KEY:64" "V_IP_HASH_SALT:32" "V_CRON_SECRET:32" \
  "V_BOT_SECRET:32" "V_TELEGRAM_WEBHOOK_SECRET:32" "V_MAILGUN_SIGNING_KEY:32" \
  "V_SENDGRID_WEBHOOK_KEY:32" "V_SIMPLEX_BRIDGE_API_KEY:32" "V_MEILI_MASTER_KEY:32" \
  "V_POSTGRES_PASSWORD:32"; do
  _name=${_pair%%:*}
  _len=${_pair#*:}
  _val=$(eval "printf '%s' \"\${$_name}\"")   # косвенное чтение, значение в переменной
  [ "${#_val}" -eq "$_len" ] || die "секрет $_name получен неверной длины (${#_val} вместо $_len) — перезапустите скрипт" 4
done

# Контроль уникальности (значения не содержат пробелов — безопасно разложить по словам)
_all_values="$V_JWT_SECRET $V_JWT_REFRESH_SECRET $V_TFA_ENCRYPTION_KEY \
$V_IP_HASH_SALT $V_CRON_SECRET $V_BOT_SECRET $V_TELEGRAM_WEBHOOK_SECRET \
$V_MAILGUN_SIGNING_KEY $V_SENDGRID_WEBHOOK_KEY $V_SIMPLEX_BRIDGE_API_KEY \
$V_MEILI_MASTER_KEY $V_POSTGRES_PASSWORD"
_seen=
for _v in $_all_values; do
  case $_seen in
    *" $_v "*) die "обнаружена коллизия сгенерированных значений — перезапустите скрипт" 4 ;;
  esac
  _seen="$_seen $_v "
done

# --- Запись файла (атомарно; шапка + трансформация шаблона) ------------------
TMP_FILE="$OUTPUT_FILE.tmp.$$"
cleanup() { rm -f "$TMP_FILE"; }
trap cleanup EXIT INT TERM

{
  printf '# ============================================================================\n'
  printf '# ВНИМАНИЕ: СЕКРЕТЫ PRODUCTION — НЕ КОММИТИТЬ, НЕ ПУШИТЬ, НЕ ПЕРЕСЫЛАТЬ.\n'
  printf '# Файл должен игнорироваться git (.gitignore: .env*); проверка:\n'
  printf '#   git check-ignore -v .env.production.generated\n'
  printf '# Сгенерировано: %s — scripts/gen-prod-secrets.sh (Task 3-b)\n' "$(date '+%Y-%m-%d %H:%M:%S %z')"
  printf '# Далее: заполните плейсхолдеры интеграций (комментарии ниже) и скопируйте\n'
  printf '# файл в .env.production:  cp .env.production.generated .env.production\n'
  printf '# Плейсхолдеры, ожидающие ручного заполнения (имена):\n'
  printf '#   NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (ключи Supabase runtime)\n'
  if [ "$VAPID_MODE" = placeholder ]; then
    printf '#   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (npx web-push generate-vapid-keys)\n'
  fi
  printf '#   остальные CHANGE_ME_* и пустые строки — интеграции (YooKassa, SMTP, OAuth, Telegram)\n'
  printf '# ============================================================================\n'
} > "$TMP_FILE"

while IFS= read -r _line || [ -n "$_line" ]; do
  case $_line in
    *=*)
      _key=${_line%%=*}
      case $_key in
        *[!A-Za-z0-9_]*|'')
          # не имя переменной (комментарий со знаком = и т.п.) — копируем как есть
          printf '%s\n' "$_line"
          ;;
        DATABASE_URL)
          printf '# ВАЖНО: пароль в DATABASE_URL должен совпадать с POSTGRES_PASSWORD ниже.\n'
          printf '%s\n' "$_line"
          ;;
        JWT_SECRET)
          printf 'JWT_SECRET=%s\n' "$V_JWT_SECRET"
          ;;
        JWT_REFRESH_SECRET)
          printf 'JWT_REFRESH_SECRET=%s\n' "$V_JWT_REFRESH_SECRET"
          ;;
        TFA_ENCRYPTION_KEY)
          printf 'TFA_ENCRYPTION_KEY=%s\n' "$V_TFA_ENCRYPTION_KEY"
          ;;
        IP_HASH_SALT)
          printf 'IP_HASH_SALT=%s\n' "$V_IP_HASH_SALT"
          ;;
        CRON_SECRET)
          printf 'CRON_SECRET=%s\n' "$V_CRON_SECRET"
          ;;
        BOT_SECRET)
          printf 'BOT_SECRET=%s\n' "$V_BOT_SECRET"
          ;;
        TELEGRAM_WEBHOOK_SECRET)
          printf 'TELEGRAM_WEBHOOK_SECRET=%s\n' "$V_TELEGRAM_WEBHOOK_SECRET"
          ;;
        MAILGUN_SIGNING_KEY)
          printf 'MAILGUN_SIGNING_KEY=%s\n' "$V_MAILGUN_SIGNING_KEY"
          ;;
        SENDGRID_WEBHOOK_KEY)
          printf 'SENDGRID_WEBHOOK_KEY=%s\n' "$V_SENDGRID_WEBHOOK_KEY"
          ;;
        SIMPLEX_BRIDGE_API_KEY)
          printf 'SIMPLEX_BRIDGE_API_KEY=%s\n' "$V_SIMPLEX_BRIDGE_API_KEY"
          ;;
        MEILI_MASTER_KEY)
          printf 'MEILI_MASTER_KEY=%s\n' "$V_MEILI_MASTER_KEY"
          ;;
        POSTGRES_PASSWORD)
          printf 'POSTGRES_PASSWORD=%s\n' "$V_POSTGRES_PASSWORD"
          ;;
        NEXT_PUBLIC_SUPABASE_ANON_KEY)
          printf '# НЕ генерируется локально: взять anon-ключ из Supabase runtime (Kong/GoTrue JWT).\n'
          printf 'NEXT_PUBLIC_SUPABASE_ANON_KEY=CHANGE_ME_REAL_ANON_KEY\n'
          ;;
        SUPABASE_SERVICE_ROLE_KEY)
          printf '# НЕ генерируется локально: взять service_role-ключ из Supabase runtime. НЕ публиковать!\n'
          printf 'SUPABASE_SERVICE_ROLE_KEY=CHANGE_ME_REAL_SERVICE_ROLE_KEY\n'
          ;;
        VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY)
          if [ "$VAPID_MODE" = generated ]; then
            printf '%s=%s\n' "$_key" "$(eval "printf '%s' \"\${V_$_key}\"")"
          else
            printf '# НЕ сгенерировано скриптом (нет base64/openssl EC): выполните на этой машине\n'
            printf '#   npx web-push generate-vapid-keys\n'
            printf '# и вставьте Public/Private ключи (base64url) в эти строки.\n'
            printf '%s=\n' "$_key"
          fi
          ;;
        *)
          # несекретный ключ — копируем плейсхолдер как есть
          printf '%s\n' "$_line"
          ;;
      esac
      ;;
    *)
      printf '%s\n' "$_line"
      ;;
  esac
done < "$EXAMPLE_FILE" >> "$TMP_FILE"

chmod 600 "$TMP_FILE"
mv -f "$TMP_FILE" "$OUTPUT_FILE"
trap - EXIT

# --- Итог: ТОЛЬКО имена ключей, никаких значений ------------------------------
info "создан файл: $OUTPUT_FILE (права 600)"
info "сгенерированы: JWT_SECRET, JWT_REFRESH_SECRET, TFA_ENCRYPTION_KEY, IP_HASH_SALT, CRON_SECRET, BOT_SECRET, TELEGRAM_WEBHOOK_SECRET, MAILGUN_SIGNING_KEY, SENDGRID_WEBHOOK_KEY, POSTGRES_PASSWORD, SIMPLEX_BRIDGE_API_KEY, MEILI_MASTER_KEY"
if [ "$VAPID_MODE" = generated ]; then
  info "сгенерированы: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (EC P-256, raw -> base64url)"
else
  info "плейсхолдер: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY — сгенерируйте вручную: npx web-push generate-vapid-keys"
fi
info "плейсхолдеры (не генерируются скриптом): NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY — ключи Supabase runtime; остальные CHANGE_ME_*/пустые — заполнить интеграции (YooKassa, SMTP, OAuth, Telegram, n8n, Метрика)"
if command -v git >/dev/null 2>&1 \
   && git -C "$ROOT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if git -C "$ROOT_DIR" check-ignore -q -- "$OUTPUT_FILE"; then
    info "git: $OUTPUT_FILE игнорируется (.gitignore .env*) — ок"
  else
    info "ПРЕДУПРЕЖДЕНИЕ: git НЕ игнорирует $OUTPUT_FILE — НЕ коммитить, добавить правило в .gitignore вручную"
  fi
fi
info "следующий шаг: bash scripts/env-check.sh production после заполнения .env.production"
