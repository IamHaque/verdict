# Verdict — Deployment Guide

## Prerequisites

- Node.js 20.x or later (LTS recommended)
- npm (ships with Node.js)
- A VPS running Ubuntu 22.04 or later (these instructions assume Ubuntu)

---

## H1. Environment Configuration

### Required environment variables

| Variable       | Description                                                          | Default  |
| -------------- | -------------------------------------------------------------------- | -------- |
| `PORT`         | Port the server listens on                                           | `3000`   |
| `ADMIN_SECRET` | Long random token for admin panel access (see below)                 | —        |

### Setup

1. Copy the example env file:

   ```bash
   cp .env.example .env
   ```

2. Generate a strong admin secret:

   ```bash
   openssl rand -hex 24
   ```

3. Edit `.env` and paste the generated value:

   ```
   ADMIN_SECRET=your-generated-48-char-hex-string
   PORT=3000
   ```

4. The server loads `.env` automatically via `dotenv` (development only — in production, set environment variables through your systemd/init config instead).

### Security note

The admin panel is **only** reachable at `https://yourdomain.com/admin/<ADMIN_SECRET>`. Anyone with this URL has full access. Share it only via direct message — never post it in the group chat.

---

## H2. Process Management (pm2)

Install pm2 globally:

```bash
npm install -g pm2
```

Start the app:

```bash
pm2 start server.js --name verdict
```

Configure pm2 to restart on VPS reboot:

```bash
pm2 startup
# Run the command pm2 outputs (it varies by OS)
pm2 save
```

Other useful commands:

```bash
pm2 status                  # check if verdict is running
pm2 logs verdict            # view logs
pm2 restart verdict         # restart after updates
pm2 stop verdict            # stop the app
```

---

## H3. Reverse Proxy + HTTPS (Nginx + Let's Encrypt)

### Install Nginx

```bash
sudo apt update
sudo apt install nginx
```

### Configure Nginx server block

Create `/etc/nginx/sites-available/verdict`:

```nginx
server {
    listen 80;
    server_name yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable the site:

```bash
sudo ln -s /etc/nginx/sites-available/verdict /etc/nginx/sites-enabled/
sudo nginx -t          # test config
sudo systemctl reload nginx
```

### Obtain a TLS certificate (Let's Encrypt)

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com
```

Certbot automatically edits the Nginx config to serve HTTPS. Certificates auto-renew; verify renewal works with:

```bash
sudo certbot renew --dry-run
```

After this, the app is available at `https://yourdomain.com/` with a valid TLS certificate.

---

## H4. Backup Routine

The entire application state lives in a single file: `db/poll.db`. Back it up with a simple cron job.

Add this to your crontab (`crontab -e`):

```cron
# Daily at 3:00 AM — copy the database to a timestamped backup
0 3 * * * cp /path/to/verdict/db/poll.db /path/to/backups/poll-$(date +\%Y\%m\%d).db
```

Create the backup directory first:

```bash
mkdir -p /path/to/backups
```

To restore from a backup:

```bash
cp /path/to/backups/poll-20250101.db /path/to/verdict/db/poll.db
pm2 restart verdict
```

---

## First-time setup on a fresh VPS

```bash
# 1. Clone the repo
git clone <repo-url> /opt/verdict
cd /opt/verdict

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Edit .env and set ADMIN_SECRET (run: openssl rand -hex 24)

# 4. Initialize the database
node db/init.js

# 5. (Optional) Seed sample data
node db/seed.js

# 6. Start with pm2
pm2 start server.js --name verdict
pm2 save
pm2 startup

# 7. Set up Nginx + HTTPS (see H3 above)
```

Your public voter URL: `https://yourdomain.com/`
Your admin URL: `https://yourdomain.com/admin/<ADMIN_SECRET>`
