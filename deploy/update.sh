#!/bin/sh
# Takes a backup, pulls the latest code, rebuilds and restarts. Migrations run when the app starts.
set -eu
cd "$(dirname "$0")/.."
docker compose exec -T backup /usr/local/bin/backup.sh
git pull --ff-only
docker compose up -d --build
docker image prune -f
echo "Updated. Check: docker compose ps && docker compose logs --tail=50 app"
