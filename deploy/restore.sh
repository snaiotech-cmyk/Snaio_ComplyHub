#!/bin/sh
# Restores a backup into the running database. THIS REPLACES ALL CURRENT DATA.
#   ./deploy/restore.sh backups/complyhub-20261214-020000.sql.gz
set -eu
FILE="${1:?Usage: deploy/restore.sh <backup.sql.gz>}"
[ -f "$FILE" ] || { echo "No such file: $FILE"; exit 1; }
. ./.env
printf "This will REPLACE all data in %s with %s. Type YES to continue: " "$POSTGRES_DB" "$FILE"
read -r ok
[ "$ok" = "YES" ] || { echo "Cancelled."; exit 1; }
docker compose stop app
docker compose exec -T db psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$POSTGRES_DB\" WITH (FORCE);" -c "CREATE DATABASE \"$POSTGRES_DB\";"
gunzip -c "$FILE" | docker compose exec -T db psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"
docker compose start app
echo "Restored."
