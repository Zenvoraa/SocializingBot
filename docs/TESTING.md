# Testing & Quality Verification

## Automated Test Suites (`backend/tests/`)
Run sequentially (`--test-concurrency=1`) against isolated MongoDB database `datingbot_test`:

1. `foundation.test.js` (5 tests): Environment validation, Winston secret redaction, Express health/404 contracts, Joi validation, Mongoose adult/wallet invariants.
2. `financial.test.js` (3 tests): Segregated wallet balances, idempotency replay protection, 5-way concurrent debit race protection, ledger immutability, manual bank-transfer pending/duplicate/single-approval workflow, fiat coin purchase.
3. `core-flows.test.js` (4 tests): Adult 18+ & verification gates, smart matchmaking & mutual match & private messaging & PII privacy & blocking, random chat zero-charge on empty queue + post-connection billing + match conversion, VIP subscriptions & expiry worker, virtual gifts, referrals & daily rewards.
4. `api-rbac.test.js` (2 tests): Admin login, TOTP 2FA, RBAC boundaries (`Moderator` vs `Finance Manager` vs `Super Admin`), overview/analytics endpoints, user token isolation.
5. `bot.test.js` (3 tests): Safe `createBot()` token skip, full registration wizard & unverified access gating, wallet/manual payment/daily reward/discovery/gifts/settings/referral flows via `bot.handleUpdate(...)` with mocked Telegram API transport & in-memory Redis adapter.
6. `phase3-admin.test.js` (1 test): Extended admin endpoints (`overview` VIP count, user detail transactions, package deactivation, subscription status update, referral summary, PNG magic-byte gift upload).
7. `security-phase4.test.js` (5 tests): Disabled admin JWT rejection, NoSQL injection (`$gt`) & unvalidated PATCH rejection, Telegram WebApp `initData` HMAC-SHA256 verification, 5-way concurrent payment approval race (1 approved, 4 rejected `409`), VIP city regex escaping & duplicate Telegram `update_id` deduplication.

## Running Verification Gates
```bash
cd backend && npm test
cd backend && npm run lint
cd backend && node scripts/benchmark.js
cd admin && npm run lint && npm run build
```

## Status Classification
- **Passed**: All 23 backend automated tests, backend syntax lint, local HTTP/MongoDB benchmark, Next.js ESLint, Next.js production build (17 routes), and Next.js server probe (`/login` 200, `/` 307 redirect).
- **Blocked / External Dependency**: Live Redis daemon (`127.0.0.1:6379`) and live Telegram Bot API network polling/webhook calls (verified using `createMemoryRedis()` and mocked Telegram `callApi` transport because neither Redis nor a live bot token is configured on this host).
- **Not Implemented**: Automated Playwright/Cypress browser E2E suite for React client interactions (admin UI routes were verified via SSR build, ESLint, server probe, and backend API integration tests).
