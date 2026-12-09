#!/usr/bin/env bash
# Восстановление сайта из копии в Cloudflare R2 (docs/backup.md). Запуск от root в /opt/europroject:
#   bash scripts/r2-backup/restore.sh              — показать, какие копии есть
#   bash scripts/r2-backup/restore.sh 2026-12-08   — вернуть базу и фото на эту дату
# Сайт (docker compose up -d) должен быть запущен. Перед восстановлением текущая база сохраняется
# в /var/backups/evropol/before-restore-….dump.
set -euo pipefail

ENV_FILE="${BACKUP_ENV:-/etc/evropol-backup.env}"
REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
LOCAL_DIR="${BACKUP_LOCAL_DIR:-/var/backups/evropol}"
COMPOSE_PROJECT="${COMPOSE_PROJECT:-europroject}"

[ -r "$ENV_FILE" ] || { echo "Нет $ENV_FILE: сначала scripts/r2-backup/setup.sh"; exit 1; }
set -a; . "$ENV_FILE"; set +a
export RCLONE_CONFIG="${RCLONE_CONFIG:-/dev/null}"  # настройки rclone берутся из переменных RCLONE_CONFIG_R2_*
# R2 не поддерживает заголовок x-amz-acl (ответ 501 NotImplemented): ACL не передаём. rclone из /usr/local/bin
# (setup.sh ставит его с rclone.org), а не 1.60 из Ubuntu: та отправляет ACL всегда.
unset RCLONE_CONFIG_R2_ACL
export PATH="/usr/local/bin:$PATH"
REMOTE="r2:${R2_BUCKET}"
cd "$REPO_DIR"

DAY="${1:-}"
if [ -z "$DAY" ]; then
  echo "Копии базы в $R2_BUCKET:"; rclone lsl "$REMOTE/db/"
  echo; echo "Восстановить: bash scripts/r2-backup/restore.sh ГГГГ-ММ-ДД"
  exit 0
fi
[[ "$DAY" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "Дата в виде ГГГГ-ММ-ДД"; exit 1; }

read -rp "База и фото сайта станут такими, как $DAY. Всё, что изменили позже, пропадёт. Продолжить? Напишите да: " OK
[ "$OK" = "да" ] || { echo "Отменено."; exit 1; }

mkdir -p "$LOCAL_DIR"; chmod 700 "$LOCAL_DIR"
DUMP="$LOCAL_DIR/restore-$DAY.dump"
if [ ! -s "$DUMP" ] && [ -s "$LOCAL_DIR/evropol-$DAY.dump" ]; then cp "$LOCAL_DIR/evropol-$DAY.dump" "$DUMP"; fi
[ -s "$DUMP" ] || rclone copyto "$REMOTE/db/evropol-$DAY.dump" "$DUMP"
docker compose exec -T db pg_restore --list < "$DUMP" >/dev/null

SAFE="$LOCAL_DIR/before-restore-$(date +%F-%H%M).dump"
echo "Сохраняю текущую базу в $SAFE"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "$SAFE"

echo "Восстанавливаю базу…"
docker compose stop app
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < "$DUMP"

echo "Возвращаю фото…"
UPLOADS="$(docker volume inspect -f '{{.Mountpoint}}' "${COMPOSE_PROJECT}_uploads")"
rclone copy "$REMOTE/uploads/current" "$UPLOADS" --transfers 8
# Фото, удалённые после этой даты, лежат в uploads/deleted/<дата удаления>
for d in $(rclone lsf "$REMOTE/uploads/deleted/" --dirs-only 2>/dev/null); do
  d="${d%/}"; [[ "$d" > "$DAY" || "$d" = "$DAY" ]] || continue
  rclone copy "$REMOTE/uploads/deleted/$d" "$UPLOADS" --ignore-existing
done
chown -R "$(stat -c '%u:%g' "$UPLOADS")" "$UPLOADS"

docker compose start app
echo "Готово: сайт восстановлен на $DAY."
