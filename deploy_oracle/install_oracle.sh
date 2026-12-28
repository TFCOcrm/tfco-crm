#!/usr/bin/env bash
# ==============================================================================
# TANVEER FAISAL & CO. (TFCO CRM) — Oracle Cloud Always-Free Ubuntu 24.04 Setup
# Installs: PowerShell 7 (pwsh), Caddy (Auto HTTPS for crm.tanveerfaisalco.com),
#           rclone (Google Drive backup for tam.pwc@gmail.com), systemd 24/7 service.
# Usage: sudo bash install_oracle.sh crm.tanveerfaisalco.com
# ==============================================================================
set -euo pipefail

DOMAIN="${1:-crm.tanveerfaisalco.com}"
APP_DIR="/opt/crm_tfco"
APP_USER="${SUDO_USER:-ubuntu}"

echo "=== [1/6] Updating system packages & adding 2GB swap (for smooth E2.1.Micro headroom) ==="
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
apt-get update -y
apt-get install -y curl wget git unzip ca-certificates gnupg apt-transport-https rclone

echo "=== [2/6] Installing PowerShell 7 (pwsh) ==="
if ! command -v pwsh >/dev/null 2>&1; then
  ARCH=$(dpkg --print-architecture)
  if [ "$ARCH" = "arm64" ]; then
    PWSH_VER="7.4.6"
    wget -q "https://github.com/PowerShell/PowerShell/releases/download/v${PWSH_VER}/powershell-${PWSH_VER}-linux-arm64.tar.gz" -O /tmp/pwsh.tar.gz
    mkdir -p /opt/microsoft/powershell/7
    tar zxf /tmp/pwsh.tar.gz -C /opt/microsoft/powershell/7
    chmod +x /opt/microsoft/powershell/7/pwsh
    ln -sf /opt/microsoft/powershell/7/pwsh /usr/bin/pwsh
    rm -f /tmp/pwsh.tar.gz
  else
    wget -q "https://packages.microsoft.com/config/ubuntu/24.04/packages-microsoft-prod.deb" -O /tmp/ms.deb
    dpkg -i /tmp/ms.deb && rm -f /tmp/ms.deb
    apt-get update -y && apt-get install -y powershell
  fi
fi
pwsh --version

echo "=== [3/6] Installing Caddy (Automatic Free Let's Encrypt HTTPS) ==="
if ! command -v caddy >/dev/null 2>&1; then
  apt-get install -y debian-keyring debian-archive-keyring
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y && apt-get install -y caddy
fi

cat >/etc/caddy/Caddyfile <<EOF
:80 {
    encode gzip
    reverse_proxy 127.0.0.1:8080
}

${DOMAIN} {
    encode gzip
    reverse_proxy 127.0.0.1:8080
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Referrer-Policy "strict-origin-when-cross-origin"
    }
}
EOF

echo "=== [4/6] Opening HTTP (80) & HTTPS (443) in Oracle Ubuntu Firewall ==="
iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT || true
iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT || true
if command -v netfilter-persistent >/dev/null 2>&1; then
  netfilter-persistent save || true
fi

echo "=== [5/6] Creating 24/7 systemd service (tfco-crm.service) ==="
mkdir -p "${APP_DIR}/data/backups"
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

cat >/etc/systemd/system/tfco-crm.service <<EOF
[Unit]
Description=Tanveer Faisal & Co. CRM Server (TFCO PMS)
After=network.target

[Service]
Type=simple
User=${APP_USER}
WorkingDirectory=${APP_DIR}
ExecStart=/usr/bin/pwsh -NoProfile -File ${APP_DIR}/server.ps1 -Port 8080 -BindHost 127.0.0.1
Restart=always
RestartSec=3
StandardOutput=append:/var/log/tfco-crm.log
StandardError=append:/var/log/tfco-crm.log

[Install]
WantedBy=multi-user.target
EOF

touch /var/log/tfco-crm.log
chown "${APP_USER}:${APP_USER}" /var/log/tfco-crm.log

systemctl daemon-reload
systemctl enable tfco-crm.service
systemctl enable caddy

echo "=== [6/6] Scheduling 6-hour Google Drive backup cron ==="
chmod +x "${APP_DIR}/deploy_oracle/backup_to_gdrive.sh" "${APP_DIR}/deploy_oracle/deploy.sh" 2>/dev/null || true
CRON_LINE="0 */6 * * * ${APP_DIR}/deploy_oracle/backup_to_gdrive.sh >> /var/log/tfco-backup.log 2>&1"
(crontab -u "${APP_USER}" -l 2>/dev/null | grep -v "backup_to_gdrive.sh"; echo "${CRON_LINE}") | crontab -u "${APP_USER}" -

echo ""
echo "Setup complete! Next steps:"
echo "  1. Upload data/database.json to ${APP_DIR}/data/database.json"
echo "  2. Run: sudo systemctl restart tfco-crm caddy"
echo "  3. Run: rclone config   (create remote named 'gdrive_tfco' linked to tam.pwc@gmail.com)"
echo "  4. Visit: https://${DOMAIN}"
