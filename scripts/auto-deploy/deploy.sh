#!/usr/bin/env bash
# Автообновление сайта «ЕвроПол» на сервере (docs/deployment.md, раздел «Автообновление»).
# Cron (/etc/cron.d/evropol-deploy) запускает скрипт каждые 2 минуты. Если в GitHub на ветке main появился новый
# коммит (например, после Merge pull request), скрипт делает git pull и docker compose up -d --build.
# Ничего нового — выходит сразу, без сборки. Ключи и пароли для GitHub не нужны: репозиторий открытый.
set -euo pipefail

# Всё внутри функции: bash читает её целиком, и git pull, меняющий этот файл, не ломает текущий запуск
main() {
  REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
  BRANCH="${DEPLOY_BRANCH:-main}"
  STATE_DIR="${DEPLOY_STATE_DIR:-/var/lib/evropol-deploy}"
  FORCE="${1:-}"

  log() { echo "$(date '+%F %T') $*"; }

  # Один запуск за раз
  exec 9>"${DEPLOY_LOCK:-/run/evropol-deploy.lock}"
  flock -n 9 || exit 0

  # Не мешать ночной копии (scripts/r2-backup): пока она идёт или вот-вот начнётся, ждём следующего запуска
  if [ "$FORCE" != "--now" ]; then
    exec 8>"${BACKUP_LOCK:-/run/evropol-backup.lock}"
    flock -n 8 || exit 0
    flock -u 8
    HM="$(TZ=Asia/Bishkek date +%H%M)"
    if [ "$HM" -ge 0325 ] && [ "$HM" -lt 0400 ]; then exit 0; fi
  fi

  cd "$REPO_DIR"
  mkdir -p "$STATE_DIR"

  CURRENT_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
  if [ "$CURRENT_BRANCH" != "$BRANCH" ]; then
    # Сервер вручную переключили на другую ветку: не трогаем
    [ -e "$STATE_DIR/branch-warned" ] || { log "на сервере ветка $CURRENT_BRANCH, а не $BRANCH: автообновление ждёт"; touch "$STATE_DIR/branch-warned"; }
    exit 0
  fi
  rm -f "$STATE_DIR/branch-warned"

  git fetch -q origin "$BRANCH" || { log "GitHub недоступен, попробую позже"; exit 0; }
  LOCAL="$(git rev-parse HEAD)"
  REMOTE="$(git rev-parse FETCH_HEAD)"
  DEPLOYED="$(cat "$STATE_DIR/deployed" 2>/dev/null || true)"
  FAILED="$(cat "$STATE_DIR/failed" 2>/dev/null || true)"

  # Нового нет: код и запущенный сайт совпадают
  if [ "$LOCAL" = "$REMOTE" ] && { [ "$DEPLOYED" = "$REMOTE" ] || [ -z "$DEPLOYED" ]; } && [ "$FORCE" != "--now" ]; then
    [ -n "$DEPLOYED" ] || echo "$LOCAL" > "$STATE_DIR/deployed"   # первый запуск: считаем текущий код выложенным
    exit 0
  fi
  # Эта версия уже не собралась: повторяем, только когда придёт следующий коммит (или запуск с --now)
  if [ "$REMOTE" = "$FAILED" ] && [ "$FORCE" != "--now" ]; then exit 0; fi

  log "обновление ${LOCAL:0:7} → ${REMOTE:0:7}"
  if ! git merge -q --ff-only FETCH_HEAD; then
    log "ОШИБКА: git pull не прошёл (на сервере изменены файлы?): $(git status --short | head -5 | tr '\n' ' ')"
    echo "$REMOTE" > "$STATE_DIR/failed"
    exit 1
  fi
  git log --oneline "${LOCAL}..${REMOTE}" | head -20 | sed 's/^/  /'

  if docker compose up -d --build --remove-orphans > "$STATE_DIR/last-build.log" 2>&1; then
    echo "$REMOTE" > "$STATE_DIR/deployed"
    rm -f "$STATE_DIR/failed"
    docker image prune -f > /dev/null 2>&1 || true
    # Сайт отвечает?
    ok=""
    for _ in $(seq 1 30); do
      if docker compose exec -T app sh -c 'wget -qO- http://127.0.0.1:4321/llms.txt' > /dev/null 2>&1; then ok=1; break; fi
      sleep 5
    done
    if [ -n "$ok" ]; then log "готово: на сайте ${REMOTE:0:7}"; else log "ВНИМАНИЕ: собрано, но сайт не ответил за 2,5 минуты"; fi
  else
    echo "$REMOTE" > "$STATE_DIR/failed"
    log "ОШИБКА сборки ${REMOTE:0:7}, сайт работает на прежней версии. Конец журнала сборки:"
    tail -25 "$STATE_DIR/last-build.log" | sed 's/^/  /'
    exit 1
  fi
}
main "$@"; exit
