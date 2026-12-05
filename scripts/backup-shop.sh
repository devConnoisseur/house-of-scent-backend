#!/usr/bin/env bash
set -euo pipefail
umask 077
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
DIRECTORY="${HOS_BACKUP_DIR:-$ROOT/backups}"
mkdir -p "$DIRECTORY"
FILE="$DIRECTORY/house_of_scent_$(date +%Y%m%d_%H%M%S).sql.gz"
trap 'rm -f "$FILE"' ERR
docker compose exec -T postgres sh -c 'pg_dump --no-owner --no-privileges -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip -c > "$FILE"
trap - ERR
find "$DIRECTORY" -name 'house_of_scent_*.sql.gz' -type f -mtime +29 -delete
echo "Backup created: $FILE"
