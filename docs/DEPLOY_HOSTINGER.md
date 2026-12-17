# Deploy ComplyHub on Hostinger KVM 2 (Mumbai)

This guide takes you from an empty Hostinger VPS to ComplyHub running on your own domain with HTTPS
and nightly backups. Plan about one hour the first time.

What you end up with, all on one VPS:

| Part | What it does |
| --- | --- |
| `app` | The ComplyHub web app (Next.js), port 3000 inside Docker only |
| `db` | PostgreSQL 16. Not reachable from the internet |
| `caddy` | HTTPS on ports 80/443 with a free Let's Encrypt certificate, renewed automatically |
| `backup` | `pg_dump` every night at 02:00 IST to `./backups`, plus a copy to S3 or Cloudflare R2 |

KVM 2 (2 vCPU, 8 GB RAM, 100 GB NVMe) is enough for many customers of 2,000-3,000 workers each.

---

## Step 1. Buy and prepare the VPS

1. In hPanel buy **KVM 2**, location **India (Mumbai)**.
2. Operating system: **Ubuntu 24.04** (plain OS, no panel). Coolify is optional; this guide uses plain Docker Compose, which is simpler to look after.
3. Set a strong root password. Note the server IP shown in hPanel.
4. In hPanel > VPS > Settings, turn on **automatic weekly snapshots** if your plan offers them (an extra safety net on top of the nightly database backups).

## Step 2. Point your domain at the server

In your domain's DNS (Hostinger or wherever the domain lives) add:

| Type | Name | Value |
| --- | --- | --- |
| A | `app` (or `@` for the bare domain) | your VPS IP |

Wait until `ping app.yourdomain.com` shows the VPS IP (usually a few minutes).

## Step 3. Make an SSH key on your computer (once)

On Windows open PowerShell, on Mac/Linux open Terminal:

```bash
ssh-keygen -t ed25519 -C "complyhub-vps"
cat ~/.ssh/id_ed25519.pub      # copy this whole line
```

## Step 4. Secure the server and install Docker

Log in once as root (password from Step 1) and run the setup script. Replace `shan` with the user name you want
and paste your public key between the quotes:

```bash
ssh root@YOUR_VPS_IP
curl -fsSL https://raw.githubusercontent.com/snaiotech-cmyk/snaio_complyhub/main/deploy/server-setup.sh -o server-setup.sh
bash server-setup.sh shan "ssh-ed25519 AAAA...your key... complyhub-vps"
```

If the repository is private, copy the script instead: `scp deploy/server-setup.sh root@YOUR_VPS_IP:` and run it.

The script: creates your user with sudo and your key, turns off password and root logins over SSH, allows only ports
22/80/443 in the firewall (ufw), enables automatic security updates and fail2ban, adds 2 GB swap, sets the time zone to
Asia/Kolkata and installs Docker.

**Before closing the root window**, open a new terminal and check you can log in with the key:

```bash
ssh shan@YOUR_VPS_IP
```

## Step 5. Get the code onto the server

If the repository is public you can simply run `git clone https://github.com/snaiotech-cmyk/snaio_complyhub.git complyhub`.
For a private repository (recommended for a commercial product), create a read-only deploy key:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N ""
cat ~/.ssh/github_deploy.pub
```

In GitHub: repository > Settings > Deploy keys > Add deploy key, paste it, leave "Allow write access" off. Then:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/github_deploy
EOF
git clone git@github.com:snaiotech-cmyk/snaio_complyhub.git complyhub
cd complyhub
```

## Step 6. Settings file

```bash
cp .env.example .env
openssl rand -base64 24      # use the output as the database password
nano .env
```

Fill in at least:

```
POSTGRES_PASSWORD=<the random password>
APP_URL=https://app.yourdomain.com
APP_DOMAIN=app.yourdomain.com
ACME_EMAIL=you@yourdomain.com
```

`DATABASE_URL` is built from these by docker-compose, so you do not need to change it. Leave `YEARLY_PRICE_INR`, `SELLER_GST_ENTITY` and `SELLER_GSTIN` as they are until pricing and the GST entity are
decided; they only change text on the Licence page.

Set `APP_SECRET` to a long random text (for example the output of `openssl rand -hex 32`) and keep it: it encrypts the
email password saved on screen.

For email (sign-in codes for new users, forgotten passwords, bug / chat / renewal notifications) the easiest way is
**Developer Admin > Email settings** after the first sign-in: fill the mail server, port, user, password and From
address, save, and press **Send test email**. You can instead fill `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`,
`MAIL_FROM` and `DEVELOPER_EMAIL` here; the screen settings win when both are set (for Hostinger mail:
`smtp.hostinger.com`, port 465 or 587). Until email is set the app still works, but nothing is
emailed: a new user cannot get their first sign-in code except from **Email outbox** in the Developer Admin panel. Save with Ctrl+O, Enter, Ctrl+X. Then `chmod 600 .env`.

## Step 7. Start everything

```bash
docker compose up -d --build
docker compose ps            # all four should be "running" / "healthy" after a minute
docker compose logs -f app   # Ctrl+C to stop watching
```

Open `https://app.yourdomain.com`. The first visit can take up to a minute while Caddy gets the certificate.

## Step 8. Create your super admin and (optionally) a demo company

```bash
docker compose exec app node dist-scripts/create-superadmin.cjs you@yourdomain.com "Shan" 'a-long-unique-password'
# optional: a demo company with the v19 test pack and December 2026 payroll already run
docker compose exec app node dist-scripts/seed-demo.cjs demo@yourdomain.com 'DemoPassword2026' demo-data
```

Sign in as the super admin to see **Companies** and **Bug reports**. Customers either sign up themselves (free month starts
automatically, set `ALLOW_SIGNUP=false` to turn this off) or you create them under Companies.

## Step 9. Off-site backups (Cloudflare R2 or AWS S3)

Nightly backups already land in `~/complyhub/backups`. To also copy them off the server:

**Cloudflare R2 (cheapest, 10 GB free):** R2 > Create bucket `complyhub-backups` > Manage R2 API tokens > Create token
with *Object Read & Write* for that bucket. Then in `.env`:

```
BACKUP_S3_BUCKET=complyhub-backups
BACKUP_S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
BACKUP_S3_REGION=auto
BACKUP_S3_ACCESS_KEY_ID=...
BACKUP_S3_SECRET_ACCESS_KEY=...
```

**AWS S3 (ap-south-1 Mumbai):** create a bucket, an IAM user with `s3:PutObject` on it, leave `BACKUP_S3_ENDPOINT` empty and
set `BACKUP_S3_REGION=ap-south-1`.

Apply and test:

```bash
docker compose up -d backup
docker compose exec backup /usr/local/bin/backup.sh
ls -lh backups/
```

Add a lifecycle rule on the bucket to delete objects older than 30-90 days.

**Test a restore every month** (on a copy or a test VPS): `./deploy/restore.sh backups/complyhub-YYYYMMDD-020000.sql.gz`.

## Step 10. Updating to a new version

```bash
cd ~/complyhub
./deploy/update.sh
```

It takes a backup, pulls the new code, rebuilds and restarts. Database changes are applied automatically when the app starts.

---

## Everyday checks

| Task | Command |
| --- | --- |
| Is everything up? | `docker compose ps` |
| App errors | `docker compose logs --tail=200 app` |
| Last backups | `ls -lh backups/ \| tail` |
| Disk space | `df -h /` |
| Restart the app | `docker compose restart app` |

## Security checklist

- [ ] SSH works with the key and `ssh root@...` is refused
- [ ] `sudo ufw status` shows only 22, 80, 443
- [ ] Postgres has no published port (`docker compose ps` shows no `5432->`)
- [ ] `.env` is `chmod 600` and never committed
- [ ] HTTPS padlock shows on the domain; `http://` redirects to `https://`
- [ ] Super admin password is long and unique
- [ ] A backup file appears in `backups/` the morning after setup, and in R2/S3 if configured
- [ ] A restore has been tested at least once

## Why not AWS EC2 + S3 for everything?

EC2 works the same way (this setup runs unchanged on any Ubuntu server), but a comparable EC2 instance in Mumbai with storage
and bandwidth costs several times more than Hostinger KVM 2. Using S3 or R2 only for backups gives you an off-site copy at
almost no cost. If you outgrow one VPS later, move Postgres to a managed database (for example AWS RDS Mumbai) by changing
`DATABASE_URL`; nothing else changes.
