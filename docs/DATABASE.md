# Database Schema & Indexing Reference

All persistent application data resides in MongoDB via Mongoose models located in `backend/src/modules/*/*.model.js`.

## Core Collections

| Collection | Model | Key Indexes | Notes |
| --- | --- | --- | --- |
| `users` | `User` | `telegramId` (unique), `referralCode` (unique sparse), `{accountStatus, lastActiveAt}`, `{isVip, vipExpiresAt}` | Enforces 18+ & ToS gate via `isEligibleForDating()` |
| `adminusers` | `AdminUser` | `email` (unique), `{isActive, role}` | `passwordHash` & `twoFactorSecret` excluded by default (`select: false`) |
| `platformsettings` | `PlatformSetting` | `key` (unique), `category` | Dynamic bot, bank transfer, coin, and referral settings |
| `profiles` | `Profile` | `userId` (unique), `{isVisible, gender, age, city}`, `{boostedUntil, updatedAt}`, `interests` | Schema enforces `age >= 18` |
| `wallets` | `Wallet` | `userId` (unique) | Separate `fiatBalance` & `coinBalance`, `min: 0`, optimistic concurrency |
| `transactions` | `Transaction` | `idempotencyKey` (unique sparse), `{userId, createdAt}`, `{walletId, createdAt}`, `{type, status, createdAt}` | Immutable ledger (updates/deletes blocked via Mongoose pre-hooks) |
| `coinpackages` | `CoinPackage` | `slug` (unique), `{isActive, sortOrder}` | Configurable store bundles |
| `coinpricings` | `CoinPricing` | `actionKey` (unique) | Dynamic per-action coin costs |
| `payments` | `Payment` | `{status, createdAt}`, `{userId, createdAt}`, partial unique `referenceNumber` (pending/approved), `proofHash` | Manual bank transfer verification & duplicate protection |
| `subscriptionplans` | `SubscriptionPlan` | `slug` (unique), `isActive` | Configurable VIP tiers & benefits |
| `subscriptions` | `Subscription` | `{userId, status}`, `{status, expiresAt}` | Tracks lifecycle & renewal notifications |
| `matches` | `Match` | `pairKey` (unique), `{users, status}`, `{initiatedBy, createdAt}` | Sorted pair key prevents duplicate pair records |
| `profileinteractions` | `ProfileInteraction` | `{actorId, targetId}` (unique), `{actorId, createdAt}` | Prevents repeated discovery recommendations |
| `randomchatsessions` | `RandomChatSession` | `{participants, status}`, `createdAt` | Links chat session to coin charge ledger entry |
| `conversations` | `Conversation` | `pairKey` (unique), `{participants, lastMessageAt}` | Tracks unread counts and per-user soft deletion |
| `messages` | `Message` | `{conversationId, createdAt}`, `{recipientId, isRead}` | Text, image, voice, media, gift, and system relays |
| `gifts` | `Gift` | `slug` (unique), `{isActive, sortOrder}` | Virtual gift store catalog |
| `gifttransactions` | `GiftTransaction` | `{recipientId, createdAt}`, `{senderId, createdAt}` | Links sent gift to coin debit ledger entry |
| `referrals` | `Referral` | `referredUserId` (unique), `{referrerId, status}` | One referrer per user to prevent reward farming |
| `rewardclaims` | `RewardClaim` | `claimKey` (unique), `{userId, rewardType, createdAt}` | Idempotent daily/profile/promo reward claims |
| `notifications` | `Notification` | `{userId, isRead, createdAt}` | Persistent notification history |
| `reports` | `Report` | `{status, createdAt}`, `{reportedUserId, status}` | User moderation queue |
| `blocks` | `Block` | `{blockerId, blockedId}` (unique), `blockedId` | Enforces exclusion in matching, chat, messaging, gifts |
| `auditlogs` | `AuditLog` | `{targetType, targetId, createdAt}`, `createdAt` | Immutable administrative action trail |

## Financial Integrity Rules
1. `Wallet.coinBalance` and `Wallet.fiatBalance` must never be negative.
2. Every balance mutation must run inside a MongoDB transaction alongside an immutable `Transaction` ledger entry.
3. Duplicate requests are rejected via unique `idempotencyKey` constraints.
4. Manual bank transfers never credit wallets automatically; admin approval is required and tracked via `creditedTransactionId`.
