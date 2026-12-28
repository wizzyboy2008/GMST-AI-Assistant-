# GMST AI Assistant

GMST-specific WhatsApp AI and group-management bot. The repository now contains the first runnable backend milestone; dashboard, richer admin commands, polls, media, scheduled announcements and reporting are still being built.

## Stack

- Node.js 20+
- Baileys WhatsApp Web client (unofficial; not a Meta/WhatsApp official API)
- Neon PostgreSQL for durable application data and encrypted WhatsApp authentication
- xKiro OpenAI-compatible API using the Cohere Command A model
- Fastify control API
- Redis Cloud reserved for queue/cache work as those modules are added

## Current bot capabilities

- QR-based WhatsApp linking and phone-number pairing-code endpoint
- Encrypted Baileys credentials and Signal keys stored in Neon using AES-256-GCM
- Reconnect after transient disconnects and process restarts
- Confirmed logout removes account-scoped auth credentials and Signal keys from Neon
- Incoming group message persistence and group participant/admin-role synchronization
- Group welcome message on new-member events
- Anti-link moderation enabled by default for newly discovered groups; deletes a detected link and removes the sender only when the connected bot account has group-admin permission. Current group admins are exempt.
- Group AI replies using the `!ai` prefix, with recent conversation context
- Direct messages receive the GMST support-number redirect
- Token-protected control API for connect, status, pairing code and logout

Baileys is an unofficial WhatsApp Web protocol library. WhatsApp can change its protocol, and account restrictions or feature changes are possible. Use a dedicated account and follow WhatsApp's terms and applicable rules. Some message history and profile details may not be available to linked devices.

## Local setup

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `DATABASE_URL` to the Neon connection string with SSL required.
5. Generate a 32-byte encryption key and base64-encode it:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
   ```

6. Set `WHATSAPP_AUTH_ENCRYPTION_KEY` to that value.
7. Set `XKIRO_API_KEY` and `BOT_CONTROL_TOKEN`.
8. Set `XKIRO_MODEL=cohere/command-a`.
9. Run `npm start`.

Keep `.env` private. Never commit database URLs, API keys, encryption keys, QR payloads, pairing codes or WhatsApp credentials.

## Control API

All control routes except `GET /health` require:

`Authorization: Bearer <BOT_CONTROL_TOKEN>`

- `GET /health` — process health
- `GET /api/status` — WhatsApp connection state and current QR data URL
- `GET /api/health/database` — Neon health
- `POST /api/whatsapp/connect` — start or resume connection
- `POST /api/whatsapp/pair-code` — body: `{"phoneNumber":"234..." }`
- `POST /api/whatsapp/logout` — logout and purge Neon auth rows

Do not expose the control API publicly until a strong `BOT_CONTROL_TOKEN` is configured and the dashboard authentication layer is in place. Keep the token in deployment secrets.

## Render deployment

Use a persistent Node web service (not a serverless function). Configure the start command as `npm start` and set the environment variables from `.env.example` in Render's secret settings. Neon stores the session; Render's filesystem is not used for Baileys auth persistence.

Required production secrets:
- `DATABASE_URL`
- `WHATSAPP_AUTH_ENCRYPTION_KEY`
- `XKIRO_API_KEY`
- `BOT_CONTROL_TOKEN`

Optional settings include `WHATSAPP_ACCOUNT_NAME`, `WHATSAPP_ACCOUNT_ID`, `XKIRO_MODEL`, `BOT_DM_REDIRECT_NUMBER`, `BOT_GROUP_AI_PREFIX`, and `WHATSAPP_AUTO_CONNECT`.

## Checks

```bash
npm run check
npm run test:neon
npm run test:redis
```

The syntax check runs without credentials. Infrastructure checks require the matching environment variables.

## Redis Free-plan note

The current Redis Cloud Free database does not offer TLS. Keep it limited to development/testing and do not put sensitive production data on an unencrypted connection. Redis is not yet required by the first bot runtime modules.

## Security

- Never commit `.env`, API keys, passwords, WhatsApp session files, or database URLs containing credentials.
- Rotate the Redis password that was previously pasted into a chat before using it.
- Never log auth credentials, Signal keys, QR payloads, pairing codes or tokens.
- Do not delete Neon auth state for temporary disconnects, restarts or timeouts.
