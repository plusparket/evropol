#!/usr/bin/env bash
# Включает автообновление сайта после Merge в GitHub (docs/deployment.md). Один раз, от root:
#   cd /opt/europroject && git pull && bash scripts/auto-deploy/setup.sh
# Выключить: bash scripts/auto-deploy/setup.sh --off
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
CRON_FILE="/etc/cron.d/evropol-deploy"
LOG="/var/log/evropol-deploy.log"

say() { printf '\n\033[1;32m%s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m%s\033[0m\n' "$*"; exit 1; }

[ "$(id -u)" = 0 ] || die "Запустите от root."

if [ "${1:-}" = "--off" ]; then
  rm -f "$CRON_FILE"
  say "Автообновление выключено. Обновлять вручную: cd /opt/europroject && git pull && docker compose up -d --build"
  exit 0
fi

cd "$DIR/../.."
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || die "На сервере не ветка main ($(git rev-parse --abbrev-ref HEAD)). Сначала: git checkout main"
git fetch -q origin main || die "Сервер не достучался до GitHub."

cat > "$CRON_FILE" <<CRON
# Автообновление сайта после Merge в GitHub: каждые 2 минуты проверяет ветку main (docs/deployment.md)
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
*/2 * * * * root /bin/bash $DIR/deploy.sh >> $LOG 2>&1
CRON
chmod 644 "$CRON_FILE"
cat > /etc/logrotate.d/evropol-deploy <<ROT
$LOG {
  monthly
  rotate 6
  compress
  missingok
  notifempty
}
ROT

say "Проверяю и выкладываю текущую версию main…"
bash "$DIR/deploy.sh" --now 2>&1 | tee -a "$LOG"

say "ГОТОВО. Теперь после Merge в GitHub сайт обновится сам через 2–10 минут. Журнал: $LOG"
