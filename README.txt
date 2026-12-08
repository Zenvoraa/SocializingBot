DatingBot
=========

DatingBot is a Telegram-based dating and social connection platform with a Next.js administration panel and a Node.js backend. The project uses MongoDB for persistent application data, Redis for caching/session/rate-limit support, Socket.IO for real-time messaging, and Telegram Bot API polling or webhook delivery.

Implemented Features
--------------------
- Telegram registration wizard with adult consent and age verification.
- Optional profile photo during registration, profile editing, photo removal, and profile visibility controls.
- Persian and English bot localization with persisted language preferences.
- Matching, discovery, mutual matches, special introduction requests, and random chat.
- Private conversations, media/attachment relay, blocking, reporting, and moderation controls.
- Wallet, segregated balances, immutable transaction ledger, coin packages, and manual bank transfer verification.
- VIP subscription plans, virtual gifts, referrals, and daily/profile reward flows.
- Admin JWT authentication, optional TOTP 2FA, role-based authorization, audit logs, and session invalidation.
- Permanent Main Owner identified by MAIN_OWNER_TELEGRAM_ID and additional Telegram-ID-linked administrators.
- Next.js admin dashboard for users, payments, wallets, coins, gifts, subscriptions, referrals, moderation, analytics, settings, and admin management.
- Persian/English admin UI with RTL/LTR switching.

Architecture
------------
- backend/: Node.js 20-compatible/Node 22 Docker runtime, Express API, Telegraf bot, MongoDB/Mongoose, Redis/ioredis, Socket.IO, node-cron workers.
- admin/: Next.js 15 App Router application.
- nginx/: Initial and HTTPS reverse proxy configurations.
- docker-compose.prod.yml: Production MongoDB, Redis, backend, admin, Nginx, and Certbot services.
- backend/uploads/: Persistent uploaded and gift files.
- scripts/: Installation, update, backup, restore, uninstall, and health scripts.

Database and Background Jobs
----------------------------
MongoDB is required. The backend creates model indexes through Mongoose and includes worker cycles for subscription expiration/reminder and random-chat cleanup. Redis is used by the backend for session/rate-limit/cache support and Docker health is required by the production stack.

One-Line Ubuntu Installation
----------------------------
After the project is published and the installer is available, run on a clean Ubuntu server:

curl -fsSL https://raw.githubusercontent.com/USERNAME/REPOSITORY/main/scripts/install.sh | sudo bash

Replace USERNAME and REPOSITORY only after configuring the actual GitHub repository. The installer asks for the Telegram token, bot username, permanent owner numeric Telegram ID, admin email/password, access mode, domain or IP, and panel port.

IP-Based Admin Access
---------------------
Select IP access during installation to configure an HTTPS reverse proxy on the server IP. A self-signed certificate is used because trusted public certificates from Certificate Authorities are generally not issued for IP-only access. The browser will show a certificate warning until a private/trusted certificate is installed.

Domain-Based Admin Access
-------------------------
Select domain access to provide a valid domain name. The installer verifies DNS resolution against the public server IP, configures Nginx, and requests a Let's Encrypt certificate with Certbot. HTTP challenge and HTTPS redirect are configured automatically.

Port Configuration
------------------
Port 443 is the recommended/default panel port. A custom HTTPS port is supported for domain or IP access. The installer configures Docker port publishing, Nginx listen/redirect behavior, and the firewall consistently. Opening SSH, HTTP 80, and the selected panel port is required.

Configuration
-------------
The installer writes /opt/datingbot/.env with mode 600. Never commit this file. Required values include:
- TELEGRAM_BOT_TOKEN
- TELEGRAM_BOT_USERNAME
- MAIN_OWNER_TELEGRAM_ID
- ADMIN_SEED_EMAIL
- ADMIN_SEED_PASSWORD
- JWT_ACCESS_SECRET
- JWT_REFRESH_SECRET
- ENCRYPTION_KEY
- INTERNAL_SERVICE_SECRET
- TELEGRAM_WEBHOOK_SECRET
- MongoDB and Redis URLs

Telegram Webhooks
-----------------
Polling is the default. Set TELEGRAM_USE_WEBHOOK=true and TELEGRAM_WEBHOOK_DOMAIN=https://your-domain:port to use webhooks. TELEGRAM_WEBHOOK_SECRET should be set in production.

Updates
-------
cd /opt/datingbot
sudo ./scripts/update.sh

The update script preserves .env, backs up MongoDB before update, and restarts the Docker Compose stack.

Backup and Restore
------------------
sudo /opt/datingbot/scripts/backup.sh
sudo /opt/datingbot/scripts/restore.sh /opt/datingbot/backups/TIMESTAMP

Backups include MongoDB, uploads, configuration, and Certbot state. Store backups encrypted outside the server.

Uninstall
---------
sudo /opt/datingbot/scripts/uninstall.sh

The default uninstall preserves Docker volumes/data. Database deletion requires an explicit confirmation and is not recommended for accidental use.

Health and Troubleshooting
--------------------------
sudo /opt/datingbot/scripts/health-check.sh

docker compose -f /opt/datingbot/docker-compose.prod.yml -f /opt/datingbot/docker-compose.override.yml ps
docker compose -f /opt/datingbot/docker-compose.prod.yml -f /opt/datingbot/docker-compose.override.yml logs --tail=200

For domain SSL failures, verify A/AAAA DNS, TCP port 80, firewall rules, and the registered domain spelling. DNS must resolve to the server public IP before Certbot issuance.

Security Notes
--------------
- Production secrets must be random and unique.
- Rotate an exposed Telegram bot token immediately in BotFather.
- Do not commit .env, database dumps, uploads, certificates, logs, or node_modules.
- MongoDB and Redis are not published outside the production Docker network.
- CORS, JWT verification, input sanitization, rate limiting, Helmet headers, and bcrypt/TOTP protections must remain enabled.

Project Structure
-----------------
backend/       Node.js API, bot, workers, MongoDB models, services, and tests
admin/         Next.js admin dashboard
nginx/         Reverse proxy configuration templates
scripts/       Installation and maintenance tools
docs/          Existing database, deployment, security, and testing documentation
uploads/       Runtime uploaded files and gift images

License
-------
No LICENSE file is included in this repository because third-party and project ownership details require explicit confirmation. Do not publish under a license unless the project owner has legal authority to do so.
