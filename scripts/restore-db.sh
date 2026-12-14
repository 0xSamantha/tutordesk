#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

: "${BACKUP_FILE:?Set BACKUP_FILE to the dump file to restore.}"
: "${RESTORE_DATABASE_URL:?Set RESTORE_DATABASE_URL to a scratch database.}"

if [[ "${CONFIRM_RESTORE:-}" != "RESTORE" ]]; then
  echo "Set CONFIRM_RESTORE=RESTORE to confirm the restore." >&2
  exit 1
fi

if [[ "${RESTORE_DATABASE_URL}" == "${DATABASE_URL:-}" ]]; then
  echo "RESTORE_DATABASE_URL must not equal DATABASE_URL." >&2
  exit 1
fi

if [[ ! -f "$BACKUP_FILE" ]]; then
  echo "Backup file not found: $BACKUP_FILE" >&2
  exit 1
fi

RESTORE_DB_NAME="$(printf '%s' "$RESTORE_DATABASE_URL" | sed 's#.*/##' | cut -d'?' -f1)"

if docker inspect tutordesk-db >/dev/null 2>&1; then
  docker exec -i tutordesk-db pg_restore -U tutordesk \
    --clean \
    --if-exists \
    --no-owner \
    --no-privileges \
    --dbname "$RESTORE_DB_NAME" < "$BACKUP_FILE"
else
  pg_restore \
    --clean \
    --if-exists \
    --no-owner \
    --no-privileges \
    --dbname "$RESTORE_DATABASE_URL" \
    "$BACKUP_FILE"
fi

echo "Restored $BACKUP_FILE into the scratch database."
