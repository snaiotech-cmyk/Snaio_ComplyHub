#!/bin/sh
# Nightly Postgres backup: compressed dump in ./backups on the VPS, copied to S3 or Cloudflare R2 when configured.
set -eu
STAMP=$(date +%Y%m%d-%H%M%S)
FILE="/backups/complyhub-${STAMP}.sql.gz"
echo "[backup] $(date) dumping ${PGDATABASE}"
pg_dump --no-owner --no-privileges --format=plain "${PGDATABASE}" | gzip -9 > "${FILE}.part"
mv "${FILE}.part" "${FILE}"
echo "[backup] saved ${FILE} ($(du -h "${FILE}" | cut -f1))"

if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  export AWS_ACCESS_KEY_ID="${BACKUP_S3_ACCESS_KEY_ID}" AWS_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET_ACCESS_KEY}" AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-auto}"
  if [ -n "${BACKUP_S3_ENDPOINT:-}" ]; then
    aws s3 cp "${FILE}" "s3://${BACKUP_S3_BUCKET}/complyhub/$(basename "${FILE}")" --endpoint-url "${BACKUP_S3_ENDPOINT}" --only-show-errors
  else
    aws s3 cp "${FILE}" "s3://${BACKUP_S3_BUCKET}/complyhub/$(basename "${FILE}")" --only-show-errors
  fi
  echo "[backup] uploaded to s3://${BACKUP_S3_BUCKET}/complyhub/"
fi

# Keep local copies for BACKUP_KEEP_DAYS days (default 14). Set an expiry rule on the bucket for the remote copies.
KEEP="${BACKUP_KEEP_DAYS:-14}"
find /backups -maxdepth 1 -type f -name 'complyhub-*.sql.gz' -mtime +"${KEEP}" -exec rm -f {} \;
echo "[backup] done"
