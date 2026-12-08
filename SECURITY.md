# Security Policy

## Supported Deployment

Only the production Docker Compose deployment and current repository source are supported for security fixes.

## Reporting a Vulnerability

Do not publish secrets or exploit details in public issues. Report suspected vulnerabilities privately to the repository maintainers. Include affected version, reproduction steps, logs with secrets removed, and suggested mitigation.

## Secret Handling

- Never commit `.env`, Telegram bot tokens, JWT secrets, encryption keys, passwords, private certificates, database dumps, or uploads.
- Rotate any credential that has been exposed before publication.
- Installer-provided secrets are stored in `/opt/datingbot/.env` with mode `600`.
- MongoDB and Redis are accessible only inside the production Docker network.

## Authentication

The backend uses bcrypt password hashing, JWT access/refresh tokens, optional RFC 6238 TOTP, failed-login lockout, and backend authorization middleware. Additional administrators share the normal admin role but cannot use owner-management APIs or mutate the permanent owner.

## Network

The public reverse proxy exposes Nginx ports only. Backend and database ports should not be published in production. CORS, Helmet, request validation, Mongo sanitization, HPP, rate limiting, and secure cookies should remain enabled.

## Updates

Apply repository releases only after testing backups and migration compatibility. Keep the server, Docker Engine, Ubuntu packages, Nginx, and Certbot renewed.
