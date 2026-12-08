# Performance Optimization & Benchmark Report

## 1. Database & Query Optimizations Implemented
- **Compound Indexes**:
  - `User`: `{ accountStatus: 1, verificationStatus: 1, profileCompleted: 1, lastActiveAt: -1 }`, `{ createdAt: 1 }`, `{ lastActiveAt: -1 }`.
  - `Profile`: `{ isVisible: 1, gender: 1, age: 1, city: 1 }`, `{ isVisible: 1, boostedUntil: -1, updatedAt: -1 }`, `{ interests: 1 }`.
  - `Payment`: `{ status: 1, reviewedAt: 1 }` for analytics revenue aggregations alongside `{ status: 1, createdAt: -1 }`.
  - `Transaction`, `Match`, `Conversation`, `Message`, `Notification`, `Report`, `Block`, `AuditLog` all have compound indexes aligned to query predicates and sort orders.
- **Bounded Candidate Scans**: `discoverProfiles` (`profiles.service.js`) and `getSmartMatches` (`matching.service.js`) bound candidate `User` fetches with `.sort({ lastActiveAt: -1 }).limit(300)` instead of scanning unlimited collections into memory.
- **Connection Pooling**: Configured `maxPoolSize: 20`, `minPoolSize: 2` in `database.js`, and `autoIndex: !env.isProduction` so production boots do not trigger runtime index builds.

## 2. Redis Optimizations
- Pricing lookups (`coins.service.js`) are cached under `pricing:<actionKey>` (`EX 60`) and invalidated on update.
- Random chat queue uses Redis `ZSET` (`rc:queue`) with score timestamps, `zremrangebyscore` stale entry pruning, `SET NX EX 10` per-user locks, `SET EX` cooldowns, and `rc:recent:<userId>` TTL (`3600s`).
- Bot sessions (`tg:session:<id>`) expire automatically after 7 days; update deduplication (`tg:upd:<id>`) expires after 300s.
- Production Redis config in `docker-compose.prod.yml` sets `--maxmemory 256mb --maxmemory-policy allkeys-lru` with AOF persistence.

## 3. Admin Dashboard Optimizations
- Pages (`/`, `/users`, `/payments`, `/wallets`, `/coins`, `/subscriptions`, `/gifts`, `/referrals`, `/moderation`, `/analytics`, `/settings`) render initial data in **Next.js Server Components**, keeping client JavaScript bundles small (`103–115 kB` First Load JS across all routes).
- Lightweight inline SVG charts (`SimpleBarChart.jsx`) avoid heavy charting library bloat.

## 4. Measured Local Benchmark Results (`backend/scripts/benchmark.js`)
Executed on `Node.js v24.19.0`, Windows 16-core host, against isolated local MongoDB (`datingbot_test`):

| Endpoint | Concurrency | Requests | RPS | Avg Latency | P95 Latency | P99 Latency | Error Rate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/v1/health/live` | 20 | 200 | 1,483.8 | 13.16 ms | 26.91 ms | 28.79 ms | 0% |
| `GET /api/v1/admin/overview` | 10 | 100 | 198.4 | 49.52 ms | 75.88 ms | 90.16 ms | 0% |

Process memory during benchmark: `148 MB` RSS / `43 MB` Heap Used.
*Limitation*: Redis-dependent random-chat HTTP load benchmarking and multi-node horizontal scaling were not executed locally because a Redis daemon is not installed on this Windows host.
