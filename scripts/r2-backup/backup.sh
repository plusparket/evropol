#!/usr/bin/env bash
# Ежедневная резервная копия сайта «ЕвроПол» в Cloudflare R2 (docs/backup.md).
#   база    → r2:<бакет>/db/evropol-ГГГГ-ММ-ДД.dump          (хранится KEEP_DAYS дней)
#   фото    → r2:<бакет>/uploads/current/                     (зеркало папки загрузок)
#             r2:<бакет>/uploads/deleted/ГГГГ-ММ-ДД/          (удалённые и заменённые в этот день, KEEP_DAYS дней)
# Запускается cron'ом от root (/etc/cron.d/evropol-backup), настройки — /etc/evropol-backup.env.
set -euo pipefail

ENV_FILE="${BACKUP_ENV:-/etc/evropol-backup.env}"
REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
LOCAL_DIR="${BACKUP_LOCAL_DIR:-/var/backups/evropol}"

log() { echo "$(date '+%F %T') $*"; }
fail() { log "ОШИБКА: $*"; exit 1; }

[ -r "$ENV_FILE" ] || fail "нет файла настроек $ENV_FILE (запустите scripts/r2-backup/setup.sh)"
set -a; . "$ENV_FILE"; set +a
export RCLONE_CONFIG="${RCLONE_CONFIG:-/dev/null}"  # настройки rclone берутся из переменных RCLONE_CONFIG_R2_*
# R2 не поддерживает заголовок x-amz-acl (ответ 501 NotImplemented): ACL не передаём. rclone из /usr/local/bin
# (setup.sh ставит его с rclone.org), а не 1.60 из Ubuntu: та отправляет ACL всегда.
unset RCLONE_CONFIG_R2_ACL
export PATH="/usr/local/bin:$PATH"
: "${R2_BUCKET:?в $ENV_FILE не задан R2_BUCKET}"
KEEP_DAYS="${KEEP_DAYS:-14}"
REMOTE="r2:${R2_BUCKET}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-europroject}"

# Два запуска одновременно не нужны
exec 9>"${BACKUP_LOCK:-/run/evropol-backup.lock}"
flock -n 9 || fail "копия уже делается"

cd "$REPO_DIR"
TODAY="$(TZ=Asia/Bishkek date +%F)"
mkdir -p "$LOCAL_DIR"
chmod 700 "$LOCAL_DIR"

# 1. База
DUMP="$LOCAL_DIR/evropol-$TODAY.dump"
log "база: pg_dump → $DUMP"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "$DUMP.part"
# Проверка: файл читается pg_restore и в нём есть таблица товаров
# (список в переменную, а не в «| grep -q»: grep закрывает канал раньше, и pipefail считает это ошибкой)
TOC="$(docker compose exec -T db pg_restore --list < "$DUMP.part")" || fail "pg_restore не читает копию базы"
grep -q 'TABLE DATA public products' <<<"$TOC" || fail "в копии базы нет таблицы товаров"
mv "$DUMP.part" "$DUMP"
log "база: $(du -h "$DUMP" | cut -f1)"
rclone copyto "$DUMP" "$REMOTE/db/evropol-$TODAY.dump" --s3-no-check-bucket
# Локально держим три последние копии базы
ls -1t "$LOCAL_DIR"/evropol-*.dump 2>/dev/null | tail -n +4 | xargs -r rm -f

# 2. Фото и файлы из админки (том uploads)
UPLOADS="$(docker volume inspect -f '{{.Mountpoint}}' "${COMPOSE_PROJECT}_uploads")"
[ -d "$UPLOADS" ] || fail "нет папки загрузок $UPLOADS"
log "фото: $(find "$UPLOADS" -type f | wc -l) файлов, синхронизация"
rclone sync "$UPLOADS" "$REMOTE/uploads/current" \
  --backup-dir "$REMOTE/uploads/deleted/$TODAY" --s3-no-check-bucket --transfers 8 --no-update-modtime --stats-one-line --stats 0

# 3. Старые копии (дата в имени старше KEEP_DAYS дней) удаляем
CUTOFF="$(TZ=Asia/Bishkek date -d "-$KEEP_DAYS days" +%F)"
for f in $(rclone lsf "$REMOTE/db/" --files-only); do
  d="${f#evropol-}"; d="${d%.dump}"
  if [[ "$d" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ && "$d" < "$CUTOFF" ]]; then
    log "удаляю старую копию базы $f"; rclone deletefile "$REMOTE/db/$f"
  fi
done
for d in $(rclone lsf "$REMOTE/uploads/deleted/" --dirs-only 2>/dev/null); do
  d="${d%/}"
  if [[ "$d" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ && "$d" < "$CUTOFF" ]]; then
    log "удаляю старые удалённые фото $d"; rclone purge "$REMOTE/uploads/deleted/$d"
  fi
done

echo "$(date '+%F %T %z') $(basename "$DUMP")" > "$LOCAL_DIR/last-success.txt"
rclone copyto "$LOCAL_DIR/last-success.txt" "$REMOTE/last-success.txt" --s3-no-check-bucket
log "готово: копия $TODAY в $REMOTE"
