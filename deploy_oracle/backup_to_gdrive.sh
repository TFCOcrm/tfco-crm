#!/usr/bin/env bash
# ==============================================================================
# TFCO CRM — Automated Google Drive Off-Site Backup (tam.pwc@gmail.com)
# Runs every 6 hours via cron. Keeps 30 days locally + syncs to Google Drive.
# ==============================================================================
set -euo pipefail

APP_DIR="/opt/crm_tfco"
DATA_DIR="${APP_DIR}/data"
BAK_DIR="${DATA_DIR}/backups"
REMOTE_NAME="gdrive_tfco"
REMOTE_FOLDER="TFCO_CRM_Backups"
STAMP=$(date -u +"%Y%m%d_%H%M%S")
OUT_FILE="${BAK_DIR}/tfco_db_${STAMP}.tar.gz"

mkdir -p "${BAK_DIR}"

if [ ! -f "${DATA_DIR}/database.json" ]; then
  echo "[$(date -u)] ERROR: ${DATA_DIR}/database.json not found."
  exit 1
fi

# Package live database + encrypted AI secrets (if present)
FILES=("database.json")
[ -f "${DATA_DIR}/ai_secrets.enc.json" ] && FILES+=("ai_secrets.enc.json")

tar -czf "${OUT_FILE}" -C "${DATA_DIR}" "${FILES[@]}"

# Keep last 30 days locally
find "${BAK_DIR}" -name "tfco_db_*.tar.gz" -mtime +30 -delete

# Upload to Google Drive (tam.pwc@gmail.com) if rclone remote is configured
if rclone listremotes 2>/dev/null | grep -q "^${REMOTE_NAME}:$"; then
  rclone copy "${OUT_FILE}" "${REMOTE_NAME}:${REMOTE_FOLDER}/" --quiet
  echo "[$(date -u)] Backup uploaded to ${REMOTE_NAME}:${REMOTE_FOLDER}/$(basename "${OUT_FILE}")"
else
  echo "[$(date -u)] Local backup saved (${OUT_FILE}). Note: Run 'rclone config' to link ${REMOTE_NAME} (tam.pwc@gmail.com)."
fi
