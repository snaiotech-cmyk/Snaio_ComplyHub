#!/bin/sh
# Runs backup.sh every night at 02:00 (container time zone, Asia/Kolkata by default).
set -e
echo "${BACKUP_CRON:-0 2 * * *} /usr/local/bin/backup.sh >> /proc/1/fd/1 2>&1" > /etc/crontabs/root
echo "Backup schedule: ${BACKUP_CRON:-0 2 * * *}"
exec crond -f -l 8
