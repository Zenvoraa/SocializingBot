# Backup, Recovery & Monitoring Guide

## 1. Backup Scope
1. **MongoDB (`datingbot` database)**: All users, profiles, wallets, immutable transactions, payments, subscriptions, matches, messages, and audit logs.
2. **Uploaded Media (`/app/uploads` volume)**: Gift images uploaded through the Admin Dashboard.
3. **Redis**: Configured with Append-Only File (`--appendonly yes --appendfsync everysec`) in `docker-compose.prod.yml` for queue/session durability across restarts.
4. **Environment Secrets (`.env`)**: Store encrypted copies offline/in a secret manager. Never commit `.env` to Git.

## 2. Automated Daily Backup (Ubuntu Cron)
Make the backup script executable:
```bash
chmod +x scripts/backup-mongodb.sh scripts/restore-mongodb.sh scripts/health-check.sh
```
Add a daily cron job (`crontab -e`) at 03:15 UTC:
```cron
15 3 * * * cd /opt/datingbot && ./scripts/backup-mongodb.sh >> /var/log/nexora-backup.log 2>&1
*/5 * * * * cd /opt/datingbot && ./scripts/health-check.sh >> /var/log/nexora-health.log 2>&1
```
- `scripts/backup-mongodb.sh` writes timestamped `mongodb_datingbot.archive.gz` and `uploads.tar.gz` directories without overwriting existing backups and prunes backups older than `RETENTION_DAYS` (default 14 days).

## 3. Restoration Procedure
1. Stop `backend` briefly during restoration to avoid concurrent writes:
   ```bash
   docker compose -f docker-compose.prod.yml stop backend
   ./scripts/restore-mongodb.sh ./backups/<TIMESTAMP>/mongodb_datingbot.archive.gz
   docker compose -f docker-compose.prod.yml start backend
   ```
2. Verify `/api/v1/health` returns HTTP `200` and confirm wallet/transaction totals in the Admin Dashboard.

## 4. Production Monitoring Checklist
- **Health Endpoint**: `GET /api/v1/health` checks MongoDB `ping` and Redis `PING` latencies (returns `200` when healthy, `503` if degraded—never exposes secrets).
- **Host Resources**: Monitor CPU, RAM (`free -m`), and disk (`df -h`, alert >= 85% via `scripts/health-check.sh`).
- **Application Errors & Alerts**: Inspect Winston JSON logs (`docker logs nexora-backend`) for `5xx` API errors, Telegraf webhook errors, `node-cron` worker failures, or payment rejection/duplicate spikes.
- **Financial Consistency**: Audit `Transaction` ledger vs `Wallet` balances periodically; manual adjustments require a reason and produce an `AuditLog` entry.
