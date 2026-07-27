# Verdict — Deployment Guide

## Prerequisites

- Node.js 20.x or later (LTS recommended) — for bare-VPS path
- Docker & Docker Compose — for container path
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

4. The server loads `.env` automatically via `dotenv` (development only — in production, set environment variables through your systemd/init config or docker-compose `env_file` instead).

### Security note

The admin panel is **only** reachable at `https://yourdomain.com/admin/<ADMIN_SECRET>`. Anyone with this URL has full access. Share it only via direct message — never post it in the group chat.

---

## Deployment Path A: Bare VPS + pm2 + Nginx

### A1. Install dependencies

```bash
cd /opt/verdict
npm install
```

### A2. Initialize the database

```bash
node db/init.js
```

(Optional) Seed sample data:

```bash
node db/seed.js
```

### A3. Process management (pm2)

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

### A4. Reverse proxy + HTTPS (Nginx + Let's Encrypt)

Install Nginx:

```bash
sudo apt update
sudo apt install nginx
```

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

Obtain a TLS certificate:

```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com
```

Certificates auto-renew; verify with:

```bash
sudo certbot renew --dry-run
```

### A5. Backup routine

Add to crontab (`crontab -e`):

```cron
0 3 * * * cp /opt/verdict/db/poll.db /path/to/backups/poll-$(date +\%Y\%m\%d).db
```

Create the backup directory first:

```bash
mkdir -p /path/to/backups
```

To restore:

```bash
cp /path/to/backups/poll-20250101.db /opt/verdict/db/poll.db
pm2 restart verdict
```

---

## Deployment Path B: Docker + Docker Compose

### B1. Build the image

```bash
docker compose build
```

### B2. Start the service

```bash
docker compose up -d
```

The app reads `PORT` and `ADMIN_SECRET` from your `.env` file (set up in H1). The database is persisted in `./db/poll.db` on the host via a mounted volume and survives container recreation.

### B3. Useful commands

```bash
docker compose logs -f      # view logs
docker compose down         # stop the container
docker compose up -d        # recreate and start (after pulling updates)
docker compose exec verdict node db/seed.js   # seed sample data
```

### B4. Reverse proxy + HTTPS

The same Nginx + certbot setup from Section A4 applies here. The Nginx `proxy_pass` address is the same (`http://127.0.0.1:3000`) since docker-compose publishes the port to the host.

### B5. Backup

Since the database lives at `./db/poll.db` on the host, the same cron-based backup from Section A5 works without changes. The container can keep running while the backup runs — SQLite handles concurrent reads safely.

---

## Upgrading an existing deployment

Schema migrations run automatically on every server startup — no manual upgrade step is required.

### Bare VPS (pm2)

```bash
cd /opt/verdict
git pull
npm install
pm2 restart verdict
```

The server will detect the old schema, apply migrations (create the `boards` table, add `board_id` columns, create a default board for existing data), then start accepting requests. Downtime is limited to the restart itself (typically <1 second).

### Docker

```bash
cd /opt/verdict
git pull
docker compose build
docker compose up -d
```

The container's startup sequence already runs migrations automatically. The database volume is untouched.

---

## First-time setup (quick reference)

### Bare VPS

```bash
git clone <repo-url> /opt/verdict
cd /opt/verdict
npm install
cp .env.example .env
# edit .env — set ADMIN_SECRET
node db/init.js
pm2 start server.js --name verdict
pm2 save
# Set up Nginx + HTTPS (see A4)
```

### Docker

```bash
git clone <repo-url> /opt/verdict
cd /opt/verdict
cp .env.example .env
# edit .env — set ADMIN_SECRET
docker compose up -d
# Set up Nginx + HTTPS (see A4)
```

---

## URLs after deployment

- Public voter URL: `https://yourdomain.com/` (redirects to `/vote/default`)
- Admin URL: `https://yourdomain.com/admin/<ADMIN_SECRET>`
- Per-board voter URL: `https://yourdomain.com/vote/<board-slug>`
