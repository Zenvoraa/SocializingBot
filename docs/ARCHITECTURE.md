# Platform Architecture — PulseMatch

## 1. Architectural Style
PulseMatch is designed as a **Modular Monolith** built on Node.js + Express.js + Mongoose + Redis + Telegraf + Socket.IO, paired with a separate Next.js (App Router, JavaScript) Admin Dashboard.

### Why a Modular Monolith?
- Strong transactional boundaries between wallet, ledger, payment approval, subscriptions, and gifts.
- Zero network serialization overhead between domain services while keeping strict module separation under `backend/src/modules/`.
- Straightforward deployment via Docker Compose on a single Linux VPS with horizontal scaling readiness via Redis state externalization.

## 2. Backend Layers

1. **Configuration (`src/config/`)**
   - `env.js`: Joi-validated environment loader (fail-fast in production).
   - `database.js`: Mongoose connection manager with pooling and health checks.
   - `redis.js`: `ioredis` client with key prefixing, retry backoff, and health checks.
   - `logger.js`: Winston logger with automatic recursive redaction of sensitive credentials and PII.
   - `constants.js`: Domain enums (account status, roles, transactions, payments, moderation).

2. **HTTP & Security Middlewares (`src/middlewares/`)**
   - `requestLogger.js`: Assigns `X-Request-Id` and logs HTTP traffic via Morgan -> Winston.
   - `security.js`: Helmet headers, strict CORS allowlist in production, `express-mongo-sanitize`, `hpp`, gzip compression.
   - `rateLimiter.js`: `express-rate-limit` backed by Redis (`rate-limit-redis`) when connected.
   - `validate.js`: Joi schema validation for `body`, `query`, and `params`.
   - `auth.js`: JWT Bearer authentication and RBAC role guards (`super_admin`, `admin`, `finance_manager`, `moderator`, `support_agent`).
   - `errorHandler.js`: Centralized normalization of `AppError`, Mongoose, Joi, and JWT errors.

3. **Domain Modules (`src/modules/`)**
   - `users`: Telegram accounts, admin accounts, platform settings.
   - `profiles`: Adult-verified profiles, preferences, visibility, boosts; profile photos are disabled.
   - `matching`: Match records and profile interaction history.
   - `random-chat`: Redis-queued matchmaking + persistent session records.
   - `messaging`: Private conversations and relayed messages.
   - `wallet` & `transactions`: Segregated fiat/coin balances and immutable financial ledger.
   - `coins`: Configurable coin packages and per-action coin pricing.
   - `payments`: Manual bank-transfer workflow with duplicate proof/reference detection.
   - `subscriptions`: Configurable VIP plans and active user subscriptions.
   - `gifts`: Virtual gift catalog and gift transactions.
   - `referrals`: Referral links/codes and anti-abuse reward claims.
   - `notifications`: In-app and Telegram notification records.
   - `moderation`: User reports, block relationships, and admin audit logs.

4. **Interfaces & Async Processing**
   - `src/routes/`: REST API (`/api/v1`) for the Admin Dashboard and internal webhooks.
   - `src/bot/`: Telegraf bot commands, inline keyboards, handlers, and registration/chat scenes.
   - `src/workers/`: Scheduled background jobs (subscription expiry checks, queue cleanup, stats aggregation).
   - `server.js`: HTTP + Socket.IO server with coordinated graceful shutdown.

## 3. Admin Dashboard (`admin/`)
- Built with **Next.js App Router** (JavaScript `.js`/`.jsx` only) and **Tailwind CSS**.
- Uses **Server Components** by default, isolating interactive controls into small Client Components only where browser state/events are needed.
- Dark-first theme aligned with operational monitoring workflows.
