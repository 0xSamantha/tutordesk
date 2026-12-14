#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -z "${DATABASE_URL:-}" && -f .env ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2-)"
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is required." >&2
  exit 1
fi

mkdir -p backups
STAMP="$(date +%Y%m%d-%H%M%S)"
FILE="backups/tutordesk-${STAMP}.dump"

if docker inspect tutordesk-db >/dev/null 2>&1; then
  if ! docker inspect -f '{{.State.Running}}' tutordesk-db | grep -q true; then
    echo "tutordesk-db exists but is not running." >&2
    exit 1
  fi
  docker exec tutordesk-db pg_dump -U tutordesk -d tutordesk \
    --format=custom \
    --no-owner \
    --no-privileges > "$FILE"
else
  if ! command -v pg_dump >/dev/null 2>&1; then
    echo "pg_dump is required. Install PostgreSQL 16 client tools." >&2
    exit 1
  fi
  pg_dump "$DATABASE_URL" \
    --format=custom \
    --no-owner \
    --no-privileges \
    --file "$FILE"
fi

echo "Backup written to $FILE"
