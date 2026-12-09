#!/usr/bin/env bash
# Настройка ежедневных копий в Cloudflare R2 на сервере (docs/backup.md). Запуск от root:
#   cd /opt/europroject && bash scripts/r2-backup/setup.sh            — первый раз (спросит ключи)
#   bash scripts/r2-backup/setup.sh --keys                             — заменить ключи
set -euo pipefail

ENV_FILE="${BACKUP_ENV:-/etc/evropol-backup.env}"
DIR="$(cd "$(dirname "$0")" && pwd)"
CRON_FILE="/etc/cron.d/evropol-backup"

say() { printf '\n\033[1;32m%s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m%s\033[0m\n' "$*"; exit 1; }

[ "$(id -u)" = 0 ] || die "Запустите от root."

# 1. rclone (программа для копирования в R2). Нужна версия с официального сайта: rclone 1.60 из Ubuntu всегда
#    передаёт заголовок x-amz-acl, а R2 отвечает на него 501 NotImplemented.
RCLONE_MIN=1.65
rclone_ok() { /usr/local/bin/rclone version 2>/dev/null | head -1 | grep -qE 'v1\.(6[5-9]|[7-9][0-9])'; }
if ! rclone_ok; then
  say "Устанавливаю rclone с rclone.org…"
  command -v curl >/dev/null || { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl >/dev/null; }
  TMP="$(mktemp -d)"
  ARCH="$(dpkg --print-architecture)"   # amd64 / arm64
  curl -fsSL -o "$TMP/rclone.zip" "https://downloads.rclone.org/rclone-current-linux-$ARCH.zip"
  python3 -I -m zipfile -e "$TMP/rclone.zip" "$TMP/x"
  install -m 755 "$TMP"/x/rclone-*/rclone /usr/local/bin/rclone
  rm -rf "$TMP"
  rclone_ok || die "Не удалось установить rclone $RCLONE_MIN+."
fi
export PATH="/usr/local/bin:$PATH"
rclone version | head -1

# 2. Ключи R2
if [ ! -s "$ENV_FILE" ] || [ "${1:-}" = "--keys" ]; then
  say "Вставьте данные из Cloudflare (правая кнопка мыши = вставить, затем Enter)."
  read -rp "1) Адрес S3 (https://….r2.cloudflarestorage.com/…) или Account ID: " ENDPOINT_IN
  ACCOUNT="$(grep -oiE '[0-9a-f]{32}' <<<"$ENDPOINT_IN" | head -1 | tr 'A-F' 'a-f' || true)"
  [ -n "$ACCOUNT" ] || die "Не нашёл Account ID (32 знака) в «$ENDPOINT_IN»."
  BUCKET_FROM_URL="$(sed -nE 's#.*r2\.cloudflarestorage\.com/([a-z0-9-]+).*#\1#p' <<<"$ENDPOINT_IN")"
  read -rp "2) Имя хранилища (Enter = ${BUCKET_FROM_URL:-evropol-backup}): " BUCKET
  BUCKET="${BUCKET:-${BUCKET_FROM_URL:-evropol-backup}}"
  read -rp "3) Access Key ID: " KEY_ID
  KEY_ID="$(tr -d '[:space:]' <<<"$KEY_ID")"
  read -rsp "4) Secret Access Key (знаки не видны, это нормально): " SECRET; echo
  SECRET="$(tr -d '[:space:]' <<<"$SECRET")"
  [ ${#KEY_ID} -ge 20 ] || die "Access Key ID слишком короткий (${#KEY_ID} знаков)."
  [ ${#SECRET} -ge 40 ] || die "Secret Access Key слишком короткий (${#SECRET} знаков)."
  echo "Получено: Access Key ID ${#KEY_ID} знаков, Secret ${#SECRET} знаков."
  umask 077
  cat > "$ENV_FILE" <<CONF
# Копии сайта в Cloudflare R2 (scripts/r2-backup, docs/backup.md). Только для root.
R2_BUCKET=$BUCKET
KEEP_DAYS=14
RCLONE_CONFIG_R2_TYPE=s3
RCLONE_CONFIG_R2_PROVIDER=Cloudflare
RCLONE_CONFIG_R2_ACCESS_KEY_ID=$KEY_ID
RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=$SECRET
RCLONE_CONFIG_R2_ENDPOINT=https://$ACCOUNT.r2.cloudflarestorage.com
RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
CONF
  chmod 600 "$ENV_FILE"
fi

sed -i '/^RCLONE_CONFIG_R2_ACL=/d' "$ENV_FILE"  # из первой версии настроек
set -a; . "$ENV_FILE"; set +a
export RCLONE_CONFIG="${RCLONE_CONFIG:-/dev/null}"  # настройки rclone берутся из переменных RCLONE_CONFIG_R2_*
# R2 не поддерживает заголовок x-amz-acl (ответ 501 NotImplemented): ACL не передаём
unset RCLONE_CONFIG_R2_ACL

# 3. Проверка доступа
say "Проверяю доступ к хранилищу $R2_BUCKET…"
if ! rclone lsf "r2:$R2_BUCKET" --max-depth 1 --retries 1 --low-level-retries 2 --contimeout 15s --timeout 30s >/dev/null 2>/tmp/evropol-backup-check.log; then
  tail -3 /tmp/evropol-backup-check.log
  rm -f "$ENV_FILE"
  die "Нет доступа к хранилищу. Проверьте имя хранилища и ключи и запустите команду ещё раз."
fi
echo "Доступ есть."

# 4. Расписание: каждый день в 03:30 по Бишкеку
if [ "$(date +%z)" = "+0600" ]; then HOUR=3; else HOUR=21; fi  # сервер в UTC → 21:30 UTC = 03:30 Бишкек
cat > "$CRON_FILE" <<CRON
# Ежедневная копия сайта в Cloudflare R2 (03:30 по Бишкеку), docs/backup.md
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
30 $HOUR * * * root /bin/bash $DIR/backup.sh >> /var/log/evropol-backup.log 2>&1
CRON
chmod 644 "$CRON_FILE"
cat > /etc/logrotate.d/evropol-backup <<'ROT'
/var/log/evropol-backup.log {
  monthly
  rotate 6
  compress
  missingok
  notifempty
}
ROT
echo "Расписание: каждый день в 03:30 по Бишкеку ($CRON_FILE)."

# 5. Первая копия прямо сейчас
say "Делаю первую копию (несколько минут)…"
bash "$DIR/backup.sh" 2>&1 | tee -a /var/log/evropol-backup.log

say "В хранилище $R2_BUCKET сейчас:"
echo "копии базы:"; rclone lsl "r2:$R2_BUCKET/db/"
printf "фото: "; rclone size "r2:$R2_BUCKET/uploads/current/" | tr '\n' ' '; echo
say "ГОТОВО. Копии делаются каждую ночь и хранятся $KEEP_DAYS дней."
