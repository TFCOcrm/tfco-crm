#!/usr/bin/env bash
# ==============================================================================
# TFCO CRM — Safe 2-Admin Code Deployment Script (Oracle Cloud VM)
# Pulls latest code from Private GitHub Repo WITHOUT touching live database.json
# ==============================================================================
set -euo pipefail

APP_DIR="/opt/crm_tfco"
cd "${APP_DIR}"

echo "=== [1/4] Creating pre-deploy backup of live database.json ==="
bash "${APP_DIR}/deploy_oracle/backup_to_gdrive.sh" || true

echo "=== [2/4] Pulling latest CRM code from Private GitHub Repo ==="
git fetch origin
git pull --ff-only origin main

echo "=== [3/4] Restarting TFCO CRM service (2-second zero-data-loss restart) ==="
sudo systemctl restart tfco-crm.service
for i in 1 2 3 4 5 6; do curl -sf http://127.0.0.1:8080/ >/dev/null && break; sleep 2; done

echo "=== [4/4] Verifying CRM HTTP health ==="
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8080/)
echo "Local CRM HTTP Status: ${HTTP_CODE}"
if [ "${HTTP_CODE}" != "200" ]; then
  echo "WARNING: Unexpected HTTP status. Check logs: tail -n 50 /var/log/tfco-crm.log"
  exit 1
fi
echo "Deployment successful! Live database.json was preserved untouched."
