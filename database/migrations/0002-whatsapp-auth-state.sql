-- WhatsApp auth-state persistence.
-- Secrets are encrypted by the application before they reach PostgreSQL.
-- The encryption key must live in the deployment secret manager, never in this database.

CREATE TABLE IF NOT EXISTS whatsapp_auth_credentials (
  account_id uuid PRIMARY KEY REFERENCES whatsapp_accounts(id) ON DELETE CASCADE,
  encrypted_creds bytea NOT NULL,
  encryption_iv bytea NOT NULL,
  encryption_auth_tag bytea NOT NULL,
  encryption_key_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS whatsapp_auth_keys (
  account_id uuid NOT NULL REFERENCES whatsapp_accounts(id) ON DELETE CASCADE,
  key_type text NOT NULL,
  key_id text NOT NULL,
  encrypted_value bytea NOT NULL,
  encryption_iv bytea NOT NULL,
  encryption_auth_tag bytea NOT NULL,
  encryption_key_version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, key_type, key_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_auth_keys_account
  ON whatsapp_auth_keys(account_id);

ALTER TABLE whatsapp_accounts
  ADD COLUMN IF NOT EXISTS logged_out_at timestamptz;

ALTER TABLE whatsapp_accounts
  ADD COLUMN IF NOT EXISTS auth_state_version integer NOT NULL DEFAULT 1;
