# Nexora Dating Bot — Telegram Social & Matchmaking Platform

Nexora is a modular, production-oriented Telegram dating and social connection platform consisting of an Express.js + Mongoose + Redis + Socket.IO + Telegraf backend and a Next.js App Router Admin Dashboard.

---

## Features

- **Telegram Bot Interface (`backend/src/bot/`)**:
  - Registration wizard with Terms/Privacy consent and 18+ adult eligibility verification gate.
  - Profile management (bio, city, interests, matching preferences, 24h boost, pause visibility, account deletion) without profile photos.
  - Profile discovery & weighted smart matchmaking (`Like`, `Skip`, `Special Intro`, mutual match alerts).
  - Redis-backed Random Chat queue with post-connection coin billing (zero charge on failed/empty match), anonymous text/photo/voice/sticker relay, and connection conversion.
  - Private messaging (text, image, voice, media) with read receipts, typing indicators, block & report controls.
  - Wallet (segregated fiat & coin balances, ledger history), configurable Coin Store, Manual Bank Transfer workflow, VIP Membership plans, Virtual Gifts, Referral Program, Daily Rewards, Notifications, and Privacy/Notification Settings.
- **Admin Dashboard (`admin/src/`)**:
  - Dark-first Next.js App Router dashboard with HTTP-only cookie JWT auth, automatic token refresh, optional TOTP 2FA, and 5-role RBAC (`super_admin`, `admin`, `finance_manager`, `moderator`, `support_agent`).
  - Executive overview, user management, manual payment evidence review & approval/rejection, wallet & immutable ledger management, coin packages & dynamic pricing, VIP plans & subscriptions, virtual gifts + image upload, referral & anti-abuse monitoring, moderation reports/blocks/audit logs, analytics charts, and platform settings.

---

## Technology Stack

- **Backend**: Node.js (>=20), Express.js, CommonJS JavaScript, Mongoose (MongoDB), `ioredis` (Redis), Telegraf, Socket.IO, Joi, Winston, Morgan, Helmet, `bcryptjs`, `jsonwebtoken`, `node-cron`.
- **Admin Dashboard**: Next.js 15 (App Router, JavaScript only), React 19, Tailwind CSS, Lucide Icons.
- **Infrastructure**: Docker, Docker Compose, Nginx reverse proxy, Let's Encrypt HTTPS.

---

## Project Architecture

```text
datingbot/
├── backend/
│   ├── src/
│   │   ├── config/          # Joi env validation, MongoDB, Redis, Winston redacting logger, constants
│   │   ├── modules/         # 15 domain modules (models + services)
│   │   ├── bot/             # Telegraf handlers, keyboards, Redis session store, spam/dedup guards
│   │   ├── middlewares/     # Security, CORS, sanitization, rate limit, Joi, JWT/RBAC, error handler
│   │   ├── routes/          # /api/v1/health, /auth, /admin, /platform
│   │   ├── services/        # Initial data seeder & exports
│   │   ├── workers/         # Cron jobs (VIP expiry, renewal reminders, stale queue cleanup)
│   │   ├── utils/           # AppError, transaction wrapper, TOTP 2FA, crypto, pagination
│   │   ├── app.js           # Express application factory
│   │   └── server.js        # HTTP + Socket.IO + Telegraf + graceful shutdown
│   ├── scripts/             # DB/Redis connectivity check & HTTP/DB benchmark
│   ├── tests/               # Node test runner suites (unit, financial, bot, RBAC, security)
│   └── Dockerfile
├── admin/                   # Next.js App Router Admin Dashboard + BFF auth/proxy routes
├── nginx/                   # Production HTTP bootstrap & HTTPS reverse proxy configs
├── scripts/                 # Ubuntu VPS backup, restore, and health-check scripts
├── docs/                    # Architecture, DB, Security, Deployment, Backup, Performance, Testing
├── docker-compose.yml       # Local development compose
├── docker-compose.prod.yml  # Hardened production compose (internal DB/Redis + Nginx)
└── .env.example
```

---

## Installation & Environment Configuration

1. Clone or open the workspace and copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Generate strong secrets for production (never reuse dev defaults):
   ```bash
   openssl rand -hex 32   # Use unique values for JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, ENCRYPTION_KEY, INTERNAL_SERVICE_SECRET, TELEGRAM_WEBHOOK_SECRET
   ```
3. Configure required environment variables in `.env`:
   - `NODE_ENV`, `PORT`, `APP_URL`, `ADMIN_URL`
   - `MONGODB_URI`, `MONGODB_MAX_POOL_SIZE`, `MONGODB_MIN_POOL_SIZE`
   - `REDIS_URL`, `REDIS_KEY_PREFIX`
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_USE_WEBHOOK`, `TELEGRAM_WEBHOOK_DOMAIN`, `TELEGRAM_WEBHOOK_SECRET`
   - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, `INTERNAL_SERVICE_SECRET`
   - `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`
   - `NEXT_PUBLIC_API_URL`, `INTERNAL_API_URL`

4. Install dependencies:
   ```bash
   cd backend && npm install
   cd ../admin && npm install
   ```

---

## MongoDB Setup

- **Local Development**: Install MongoDB 7/8 (`127.0.0.1:27017`) or run via Docker (`docker compose up -d mongodb`).
- **Replica Set (`rs0`) for Multi-Document Transactions**: Production and `docker-compose.prod.yml` run MongoDB with `--replSet rs0`. Initialize once on first boot:
  ```bash
  docker exec -it nexora-mongodb mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'mongodb:27017'}]})"
  ```
- On standalone local MongoDB instances without `rs0`, `backend/src/utils/transaction.js` automatically falls back to atomic conditional `findOneAndUpdate` + idempotency key guards.

---

## Redis Setup

- Redis is used for random chat matchmaking queues, duplicate-update guards, bot session persistence, rate limiting, and pricing caches.
- Run locally (`127.0.0.1:6379`) or via Docker (`docker compose up -d redis`).
- Verify MongoDB + Redis connectivity anytime:
  ```bash
  cd backend && npm run test:db
  ```

---

## Telegram Bot Configuration

1. Create a bot via `@BotFather` on Telegram and copy the token into `TELEGRAM_BOT_TOKEN` and username into `TELEGRAM_BOT_USERNAME`.
2. **Local Development (Polling)**: Set `TELEGRAM_USE_WEBHOOK=false`. The backend launches `bot.launch()` automatically when `TELEGRAM_BOT_TOKEN` is configured.
3. **Production (Webhook)**: Set `TELEGRAM_USE_WEBHOOK=true`, `TELEGRAM_WEBHOOK_DOMAIN=https://YOUR_DOMAIN.com`, and a strong `TELEGRAM_WEBHOOK_SECRET`. Nginx forwards `/telegram/webhook` to the backend.

---

## Admin Dashboard Setup

1. Ensure `INTERNAL_API_URL` points to the backend (e.g. `http://localhost:4000/api/v1` locally or `http://backend:4000/api/v1` in Docker).
2. On first backend startup, `seedDefaults()` creates the initial Super Admin using `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD`, plus default coin packages, pricing, VIP plans, gifts, and settings.
3. Open `http://localhost:3000/login`, sign in, and enable 2FA under **Settings & RBAC** for production accounts.

---

## Local Development

```bash
# Terminal 1: Start MongoDB & Redis (if using Docker)
docker compose up -d mongodb redis

# Terminal 2: Backend API + Bot + Workers (port 4000)
cd backend && npm run dev

# Terminal 3: Next.js Admin Dashboard (port 3000)
cd admin && npm run dev
```

---

## Testing

```bash
# Backend unit, financial, bot, RBAC, and security tests
cd backend && npm test

# Backend syntax check
cd backend && npm run lint

# Controlled local HTTP/MongoDB benchmark
cd backend && node scripts/benchmark.js

# Admin Dashboard ESLint & production build
cd admin && npm run lint && npm run build
```

See [docs/TESTING.md](docs/TESTING.md) for full details and observed test results.

---

## Production Deployment & Maintenance

- Full Ubuntu VPS + Docker + Nginx + Let's Encrypt HTTPS instructions: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- Backup & disaster recovery runbook: [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md)
- Security architecture & audit summary: [docs/SECURITY.md](docs/SECURITY.md)
- Performance & indexing analysis: [docs/PERFORMANCE.md](docs/PERFORMANCE.md)

---

## Troubleshooting

- **`Redis connection closed / ECONNREFUSED 127.0.0.1:6379`**: Start Redis (`docker compose up -d redis` or install Redis/WSL2 on Windows) before launching `backend/src/server.js`.
- **Telegram bot skips launch**: Check that `TELEGRAM_BOT_TOKEN` in `.env` does not start with `replace_with_`.
- **Admin login fails with `401` or `TWO_FACTOR_REQUIRED`**: Verify seeded admin credentials and enter your 6-digit TOTP code if 2FA is enabled.
- **MongoDB transactions error on standalone DB**: Initialize replica set `rs0` in Docker/production (`rs.initiate(...)`).
