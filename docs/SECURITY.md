# Security Architecture & Audit Report

## 1. Authentication & Session Security
- **Admin Auth**: Password hashing via `bcryptjs` (`BCRYPT_ROUNDS=12`), brute-force lockout (5 failed attempts -> 15-minute lock), short-lived JWT access tokens (`15m`), refresh tokens (`7d`), and optional RFC 6238 TOTP 2FA.
- **Active Admin Verification**: `authenticateAdmin` (`backend/src/middlewares/auth.js`) verifies both the JWT signature and checks `AdminUser.isActive` in MongoDB so deactivated admins lose access immediately.
- **Admin Dashboard Cookies**: Tokens are stored in `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies set by Next.js Route Handlers (`/api/auth/login`). Client components never read raw JWTs from `localStorage`.
- **BFF Proxy Allowlist**: `/api/proxy/[...path]` restricts forwarding strictly to `admin/` and `auth/` backend paths and rejects traversal segments.
- **Platform Bootstrap Protection**: `POST /api/v1/platform/users/register` is guarded by `authenticatePlatformBootstrap`, requiring either a valid Telegram WebApp `initData` HMAC-SHA256 signature or `X-Internal-Key` matching `INTERNAL_SERVICE_SECRET` whenever deployed in production or when bot/internal secrets are configured.

## 2. Authorization & RBAC
Five distinct roles are enforced on backend routes via `authorizeRoles(...)`:
- `super_admin` — Full access, admin creation, settings, audit logs.
- `admin` — Operations, moderation, settings, audit logs.
- `finance_manager` — Payments review, wallets, ledger adjustments, coin packages/pricing, analytics.
- `moderator` — User verification, suspensions/restorations, reports, blocks.
- `support_agent` — Overview & user lookup.

## 3. Financial Integrity Controls
- Segregated `fiatBalance` and `coinBalance` with schema-level `min: 0` and integer validation for coins.
- Immutable `Transaction` ledger blocking `updateOne`, `findOneAndUpdate`, `deleteOne`, and `deleteMany`.
- Mandatory `idempotencyKey` deduplication + atomic conditional `Wallet.findOneAndUpdate` filters (`{ [balanceField]: { $gte: amount }, isFrozen: false }`).
- Manual bank transfers stay `PENDING` until an authorized finance admin approves; duplicate `referenceNumber` and `proofHash` (SHA-256) submissions are rejected; concurrent approval attempts are serialized atomically (`status: PENDING -> APPROVED`) so a payment can never credit twice.

## 4. Input Validation, Headers & Privacy
- `helmet`, strict production `cors` allowlist, `express-mongo-sanitize`, `hpp`, `compression`, and `Joi` request validation (`stripUnknown: true`).
- Next.js security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`).
- Gift image uploads validate exact `data:image/(png|jpeg|webp)` base64 headers, `<= 2 MB` size, and binary file magic bytes, writing random UUID filenames under `/uploads/gifts/` served with `X-Content-Type-Options: nosniff`.
- Regex metacharacters in search/city filters are escaped to prevent ReDoS.
- `redactSensitive()` in Winston strips passwords, tokens, secrets, and `botToken` from logs.
- Private Telegram fields (`telegramId`, `username`, `firstName`, `lastName`) are stripped from `sanitizePublicProfile()`.

## 5. Adult Eligibility & Verification
- Dating features (`discover`, `smart matching`, `random chat`, `messaging`, `gifts`) enforce `assertDatingEligible()` on the backend and `createRequireVerifiedAdult()` on Telegram bot callbacks/commands.
- **Age Verification Provider Note**: Phase 1–4 implements birth-year adult consent + admin manual verification (`verificationStatus`). No government ID documents are stored on disk to minimize PII liability; if regulated KYC is required in your jurisdiction, integrate an external age-estimation/KYC provider webhook before calling `completeAgeVerification()`.
