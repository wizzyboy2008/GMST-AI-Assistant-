# GMST AI Assistant

Backend foundation for the GMST WhatsApp AI and group-management project.

## Current infrastructure

- **PostgreSQL:** Neon project `GMST`, database `neondb`, PostgreSQL 18.
- **Redis:** Redis Cloud `gmst-ai-redis` (30 MB Free plan).
- **Redis client:** Node.js `redis` package.
- **PostgreSQL client:** `pg` (node-postgres).

## Local setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Fill in the Redis host, port, username and a newly rotated password.
5. Keep `.env` private. It is ignored by Git.

Run the infrastructure tests:

```bash
npm run test:redis
npm run test:neon
# or run both
npm run test:infrastructure
```

## Redis Free-plan note

The Redis Cloud 30 MB Free plan currently does not offer TLS. This repository therefore leaves TLS disabled in the example configuration. Use this database only for development/testing and do not put sensitive or production data on an unencrypted connection. Set `REDIS_TLS=true` only after moving to a Redis plan/database that supports TLS and enabling it there.

## Neon

Set `DATABASE_URL` using the connection string from Neon Console > Connect. Keep `sslmode=require` in the connection string. The backend uses a small PostgreSQL connection pool and validates the TLS certificate. Never commit database credentials.

## Security

- Never commit `.env`, API keys, passwords, WhatsApp session files, or database URLs containing credentials.
- The Redis password previously pasted into a chat should be rotated before use.
- Use deployment-provider secret/environment-variable settings for hosted environments.
