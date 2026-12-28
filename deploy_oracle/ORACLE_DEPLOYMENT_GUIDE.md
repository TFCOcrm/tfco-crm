# TFCO CRM — Oracle Cloud Always-Free + Hostinger (`crm.tanveerfaisalco.com`) + Google Drive (`tam.pwc@gmail.com`) Guide

## Step 1: Create Oracle Cloud Always-Free Account (3 minutes — done by you)
1. Open https://signup.oraclecloud.com/
2. Sign up using **`tam.pwc@gmail.com`**.
3. **Home Region:** Pakistan is not listed — select **UAE East (Dubai)** or **UAE Central (Abu Dhabi)** (lowest latency to Pakistan; alternatively **Saudi Arabia West (Jeddah)** or **Germany Central (Frankfurt)**).
4. Complete email, SMS, and card identity verification (Always-Free tier stays **\$0/month**).

## Step 2: Create the Always-Free Ubuntu 24.04 VM
1. In Oracle Cloud Console → **Compute → Instances → Create Instance**.
2. **Name:** `tfco-crm-prod`
3. **Image:** **Canonical Ubuntu 24.04**
4. **Shape:** Click *Change Shape* → **Ampere (ARM)** → `VM.Standard.A1.Flex` → **2 OCPUs, 12 GB RAM** (100% Always Free).
5. **SSH Keys:** Download and save the Private Key (`tfco-oracle.key`) safely on both Admin PCs.
6. Click **Create** and note the **Public IPv4 Address** (e.g., `129.151.x.x`).
7. **Open Web Ports (80 & 443):**
   * Click your Instance → **Subnet** → **Default Security List** → **Add Ingress Rules**:
     * Source CIDR `0.0.0.0/0`, Protocol `TCP`, Destination Port `80`
     * Source CIDR `0.0.0.0/0`, Protocol `TCP`, Destination Port `443`

## Step 3: Point Hostinger Subdomain (`crm.tanveerfaisalco.com`) to Oracle VM
1. Log in to **Hostinger hPanel** → **Domains → tanveerfaisalco.com → DNS / Nameservers**.
2. Add **one `A` record**:
   * **Type:** `A`
   * **Name:** `crm`
   * **Points to:** `<Your Oracle Public IPv4>`
   * **TTL:** `300` (or Auto)
3. Your main website (`www.tanveerfaisalco.com`) stays completely untouched!

## Step 4: Set Up Private GitHub Repo for 2 Admins
1. Create a **Private** repository on GitHub (e.g., `tfco-crm`) and invite your **2nd Admin's GitHub ID** under **Settings → Collaborators**.
2. From this PC (`D:\CRM_TFCO`):
   ```powershell
   cd D:\CRM_TFCO
   git init
   git add .
   git commit -m "Initial TFCO CRM production release"
   git branch -M main
   git remote add origin https://github.com/<your-org>/tfco-crm.git
   git push -u origin main
   ```
   *(Because `.gitignore` excludes `data/database.json` and `data/ai_secrets.*`, your client data is NEVER uploaded to GitHub!)*

## Step 5: Deploy & Upload Live Data to Oracle VM
1. SSH into Oracle VM:
   ```bash
   ssh -i tfco-oracle.key ubuntu@<ORACLE_IP>
   ```
2. Clone your private repo into `/opt/crm_tfco` and run the 1-command installer:
   ```bash
   sudo mkdir -p /opt/crm_tfco && sudo chown ubuntu:ubuntu /opt/crm_tfco
   git clone https://github.com/<your-org>/tfco-crm.git /opt/crm_tfco
   sudo bash /opt/crm_tfco/deploy_oracle/install_oracle.sh crm.tanveerfaisalco.com
   ```
3. From your Windows PC, copy your live `database.json` (168 clients, 28 users) to Oracle VM:
   ```powershell
   scp -i tfco-oracle.key D:\CRM_TFCO\data\database.json ubuntu@<ORACLE_IP>:/opt/crm_tfco/data/database.json
   ```
4. Start the CRM & HTTPS reverse proxy on Oracle VM:
   ```bash
   sudo systemctl restart tfco-crm caddy
   ```
5. Open **`https://crm.tanveerfaisalco.com`** — live 24/7 with automatic HTTPS!

## Step 6: Link Automated 6-Hour Google Drive Backups (`tam.pwc@gmail.com`)
On the Oracle VM:
```bash
rclone config
```
* Choose **`n`** (New remote) → Name: **`gdrive_tfco`** → Storage: **`drive`** (Google Drive) → Sign in with **`tam.pwc@gmail.com`**.
* Test immediately:
  ```bash
  bash /opt/crm_tfco/deploy_oracle/backup_to_gdrive.sh
  ```
* From then on, `cron` automatically backs up `database.json` + encrypted secrets every 6 hours to **`TFCO_CRM_Backups`** in `tam.pwc@gmail.com`'s Google Drive!

## How Both Admins Update the CRM Later
* **Daily CRM changes (users, roles, clients, invoices, settings, AI):** Both Admins simply log into `https://crm.tanveerfaisalco.com` in any browser.
* **Code updates (from either Admin's PC):**
  1. Edit & test locally → `git push origin main`
  2. SSH to Oracle VM and run: `bash /opt/crm_tfco/deploy_oracle/deploy.sh`
  *(Automatically backs up `database.json`, pulls new code, restarts in 2 seconds, and preserves all live data!)*
