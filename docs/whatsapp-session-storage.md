# WhatsApp session storage and logout lifecycle

## Requirement

Neon PostgreSQL is the durable store for the Baileys WhatsApp authentication state. Render's filesystem is not used for session persistence, so a Render Free instance restart/redeploy does not erase the WhatsApp login.

## Stored state

- `whatsapp_auth_credentials`: encrypted serialized Baileys `creds` state, one row per WhatsApp account.
- `whatsapp_auth_keys`: encrypted Baileys Signal/key-store entries, one row per account and key type/key id.
- Both tables reference `whatsapp_accounts` with `ON DELETE CASCADE`.

The application must encrypt every credential and key payload with authenticated encryption (AES-256-GCM) before writing it to Neon. Store the encryption key as a Render secret such as `WHATSAPP_AUTH_ENCRYPTION_KEY`; never store it in Neon, GitHub, source code, logs, or chat. Use a unique random IV/nonce for every encryption operation and store the authentication tag. Keep a key version to support planned key rotation.

## Logout behavior

When WhatsApp reports a confirmed logged-out state (for example, Baileys' logged-out disconnect reason), the backend must:
1. Stop reconnect attempts for that account.
2. In one PostgreSQL transaction, delete that account's rows from `whatsapp_auth_keys` and `whatsapp_auth_credentials`.
3. Clear any session reference and update `whatsapp_accounts.status = 'logged_out'`, set `logged_out_at = now()`.
4. Emit a dashboard connection-status event.

Do not delete credentials for temporary network loss, server restart, timeout, or a reconnectable disconnect. Those states must preserve the session so automatic reconnection can work.

Explicit user-initiated disconnect/logout should run the same cleanup after the WhatsApp logout operation is confirmed. Account deletion also cascades to both auth tables.

## Baileys adapter requirements

Implement a PostgreSQL-backed Baileys auth-state adapter (credentials plus Signal key store). Do not use `useMultiFileAuthState` or local files as the production persistence mechanism. Serialize/deserialize Baileys values with its supported Buffer/Uint8Array JSON handling so binary key material survives round trips. Batch key updates in transactions, and use account-scoped queries.

## Deployment configuration

Required Render secrets:
- `DATABASE_URL`: Neon pooled connection string with TLS/SSL required.
- `WHATSAPP_AUTH_ENCRYPTION_KEY`: 32-byte key encoded as base64 (generate securely outside GitHub).

Render should only hold the encryption key and database connection secret; the actual WhatsApp auth credentials and Signal keys live encrypted in Neon.

## Operational safeguards

- Never log credentials, Signal keys, QR payloads, pairing codes, database URLs, or encryption keys.
- Restrict database access to the backend service identity.
- Back up Neon securely; consider that backups may retain encrypted credentials after a logout until backup retention expires. If immediate cryptographic erasure from backups is required, use per-session data-encryption keys and destroy the wrapped key on logout.
- Test reconnect, process restart, temporary disconnect, explicit logout, and revoked-session behavior before production.
