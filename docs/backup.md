# Резервные копии в Cloudflare R2

Каждую ночь в 03:30 по Бишкеку сервер сохраняет базу и загруженные фото в хранилище Cloudflare R2. Код сайта лежит
в GitHub, его копировать не нужно.

| Что | Где в хранилище | Сколько хранится |
|---|---|---|
| База (товары, тексты, страницы, заявки, пользователи админки) | `db/evropol-ГГГГ-ММ-ДД.dump` | 14 дней |
| Фото и файлы из админки (том `uploads`) | `uploads/current/` | всегда текущее состояние |
| Фото, удалённые или заменённые в админке | `uploads/deleted/ГГГГ-ММ-ДД/` | 14 дней |
| Время последней удачной копии | `last-success.txt` | — |

Фото копируются целиком только в первый раз, дальше уходят новые и изменённые файлы. Бесплатного объёма R2 (10 ГБ)
хватает с запасом.

Файл `.env` с паролями сервера в копию не входит: он лежит на сервере (`/opt/europroject/.env`) и в
`/root/backup-2026-11-27/`. Для восстановления на новом сервере достаточно нового `.env`.

## Файлы

- `scripts/r2-backup/backup.sh` — делает копию: `pg_dump` базы с проверкой через `pg_restore --list`, `rclone sync`
  фото, удаление копий старше `KEEP_DAYS` (по дате в имени). Три последних копии базы лежат и на сервере в
  `/var/backups/evropol/`.
- `scripts/r2-backup/setup.sh` — ставит текущий `rclone` с rclone.org (1.60 из Ubuntu не подходит: R2 отвечает 501), спрашивает ключи R2, пишет их в `/etc/evropol-backup.env` (только root),
  проверяет доступ, ставит расписание `/etc/cron.d/evropol-backup` и сразу делает первую копию.
- `scripts/r2-backup/restore.sh` — показывает копии и восстанавливает базу и фото на выбранную дату.
- Журнал: `/var/log/evropol-backup.log`.

## Настройка (один раз)

### 1. Хранилище в Cloudflare

1. Войдите на [dash.cloudflare.com](https://dash.cloudflare.com).
2. Слева **Storage & databases → R2 Object Storage** (или **R2**). Если R2 ещё не включён, Cloudflare попросит карту
   или PayPal: бесплатный объём 10 ГБ, за него не списывают.
3. **Create bucket**, имя `evropol-backup`, остальное без изменений, **Create bucket**.
4. Вернитесь на страницу R2, справа **API → Manage API tokens** (или **Manage R2 API Tokens**) → **Create Account API
   token** (или **Create API token**).
5. Имя `evropol-server`. **Permissions: Object Read & Write**. **Specify bucket(s): Apply to specific buckets only →
   evropol-backup**. **TTL: Forever**. **Create API Token**.
6. Страница покажет **Access Key ID**, **Secret Access Key** и адрес S3 (`https://….r2.cloudflarestorage.com`).
   Не закрывайте её: секретный ключ показывается один раз. В чат и в письма ключи не отправляйте.

### 2. Сервер

После того как изменения из GitHub попали на сервер, в PowerShell:

```powershell
ssh -t -i $env:USERPROFILE\.ssh\evropol_vps root@178.219.159.138 "cd /opt/europroject && git pull && bash scripts/r2-backup/setup.sh"
```

Скрипт по очереди спросит адрес S3, имя хранилища (Enter, если `evropol-backup`), Access Key ID и Secret Access Key.
Вставка в PowerShell: правая кнопка мыши, потом Enter. Секретный ключ при вставке не виден, это нормально. В конце
скрипт сделает первую копию и покажет, что лежит в хранилище.

Заменить ключи: `bash scripts/r2-backup/setup.sh --keys`.

## Проверка

```bash
tail -20 /var/log/evropol-backup.log                              # журнал последних копий
set -a; . /etc/evropol-backup.env; set +a; export RCLONE_CONFIG=/dev/null
rclone cat r2:$R2_BUCKET/last-success.txt                         # когда была последняя удачная копия
```

Копии видны и в Cloudflare: R2 → `evropol-backup` → папки `db` и `uploads`.

## Восстановление

На сервере в `/opt/europroject`, сайт запущен (`docker compose up -d`):

```bash
bash scripts/r2-backup/restore.sh              # список копий
bash scripts/r2-backup/restore.sh 2026-12-08   # вернуть базу и фото на эту дату (спросит «да»)
```

Скрипт сохраняет текущую базу в `/var/backups/evropol/before-restore-….dump`, останавливает `app`, восстанавливает
базу (`pg_restore --clean --if-exists --no-owner`), возвращает фото из `uploads/current` и фото, удалённые после этой
даты, и запускает `app`.

**Новый сервер с нуля:** установить сайт по [deployment.md](deployment.md) (`.env`, `docker compose up -d --build`),
затем `bash scripts/r2-backup/setup.sh` с теми же ключами и `bash scripts/r2-backup/restore.sh <дата>`. Перед восстановлением
на новом сервере удалите расписание (`rm /etc/cron.d/evropol-backup`), чтобы пустой сайт не записал копию поверх
настоящей, и верните его (`bash scripts/r2-backup/setup.sh`) после восстановления.
