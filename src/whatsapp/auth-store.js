import 'dotenv/config';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { getDatabasePool } from '../config/database.js';
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

const pool = () => getDatabasePool();
let writeQueue = Promise.resolve();
// Prevent late events from an old socket from recreating auth rows after logout.
const authGenerations = new Map();
const generationFor = (accountId) => authGenerations.get(accountId) || 0;

function serialize(value) {
  return JSON.stringify(value, BufferJSON.replacer);
}
function deserialize(value) {
  return JSON.parse(value, BufferJSON.reviver);
}
function encryptionKey() {
  const encoded = process.env.WHATSAPP_AUTH_ENCRYPTION_KEY;
  if (!encoded) throw new Error('WHATSAPP_AUTH_ENCRYPTION_KEY is required.');
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32) throw new Error('WHATSAPP_AUTH_ENCRYPTION_KEY must decode to exactly 32 bytes.');
  return key;
}
function encrypt(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(serialize(value), 'utf8'), cipher.final()]);
  return { encrypted, iv, tag: cipher.getAuthTag(), version: 1 };
}
function decrypt(row, column = 'encrypted_value') {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), row.encryption_iv);
  decipher.setAuthTag(row.encryption_auth_tag);
  const plain = Buffer.concat([decipher.update(row[column]), decipher.final()]).toString('utf8');
  return deserialize(plain);
}
function serialWrite(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

export async function resolveWhatsAppAccount() {
  const db = pool();
  const configuredId = process.env.WHATSAPP_ACCOUNT_ID;
  if (configuredId) {
    const found = await db.query('SELECT id, status, jid FROM whatsapp_accounts WHERE id = $1', [configuredId]);
    if (!found.rowCount) throw new Error('WHATSAPP_ACCOUNT_ID does not exist in whatsapp_accounts.');
    return found.rows[0];
  }
  const name = process.env.WHATSAPP_ACCOUNT_NAME || 'GMST WhatsApp';
  const found = await db.query('SELECT id, status, jid FROM whatsapp_accounts WHERE account_name = $1 ORDER BY created_at LIMIT 1', [name]);
  if (found.rowCount) return found.rows[0];
  const created = await db.query(
    "INSERT INTO whatsapp_accounts (account_name, status) VALUES ($1, 'disconnected') RETURNING id, status, jid",
    [name]
  );
  return created.rows[0];
}

export async function loadAuthState(accountId) {
  const db = pool();
  const generation = generationFor(accountId);
  const result = await db.query(
    'SELECT encrypted_creds, encryption_iv, encryption_auth_tag FROM whatsapp_auth_credentials WHERE account_id = $1',
    [accountId]
  );
  const creds = result.rowCount
    ? decrypt(result.rows[0], 'encrypted_creds')
    : initAuthCreds();

  const state = {
    creds,
    keys: {
      get: async (type, ids) => {
        if (!ids.length) return {};
        const rows = await db.query(
          'SELECT key_id, encrypted_value, encryption_iv, encryption_auth_tag FROM whatsapp_auth_keys WHERE account_id = $1 AND key_type = $2 AND key_id = ANY($3::text[])',
          [accountId, type, ids]
        );
        const values = {};
        for (const row of rows.rows) {
          let value = decrypt(row);
          if (type === 'app-state-sync-key' && value) {
            value = proto.Message.AppStateSyncKeyData.fromObject(value);
          }
          values[row.key_id] = value;
        }
        return values;
      },
      set: async (data) => serialWrite(async () => {
        if (generation !== generationFor(accountId)) return;
        const client = await db.connect();
        try {
          await client.query('BEGIN');
          for (const [type, entries] of Object.entries(data)) {
            for (const [keyId, value] of Object.entries(entries)) {
              if (value === null || value === undefined) {
                await client.query(
                  'DELETE FROM whatsapp_auth_keys WHERE account_id = $1 AND key_type = $2 AND key_id = $3',
                  [accountId, type, keyId]
                );
                continue;
              }
              const sealed = encrypt(value);
              await client.query(
                `INSERT INTO whatsapp_auth_keys
                  (account_id, key_type, key_id, encrypted_value, encryption_iv, encryption_auth_tag, encryption_key_version, updated_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,now())
                 ON CONFLICT (account_id,key_type,key_id) DO UPDATE SET
                  encrypted_value=EXCLUDED.encrypted_value,
                  encryption_iv=EXCLUDED.encryption_iv,
                  encryption_auth_tag=EXCLUDED.encryption_auth_tag,
                  encryption_key_version=EXCLUDED.encryption_key_version,
                  updated_at=now()`,
                [accountId, type, keyId, sealed.encrypted, sealed.iv, sealed.tag, sealed.version]
              );
            }
          }
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      })
    }
  };

  const saveCreds = () => serialWrite(async () => {
    if (generation !== generationFor(accountId)) return;
    const sealed = encrypt(state.creds);
    await db.query(
      `INSERT INTO whatsapp_auth_credentials
        (account_id, encrypted_creds, encryption_iv, encryption_auth_tag, encryption_key_version, updated_at)
       VALUES ($1,$2,$3,$4,$5,now())
       ON CONFLICT (account_id) DO UPDATE SET
        encrypted_creds=EXCLUDED.encrypted_creds,
        encryption_iv=EXCLUDED.encryption_iv,
        encryption_auth_tag=EXCLUDED.encryption_auth_tag,
        encryption_key_version=EXCLUDED.encryption_key_version,
        updated_at=now()`,
      [accountId, sealed.encrypted, sealed.iv, sealed.tag, sealed.version]
    );
  });

  if (!result.rowCount) await saveCreds();
  return { state, saveCreds };
}

export async function markAccountStatus(accountId, status, jid = null) {
  await pool().query(
    `UPDATE whatsapp_accounts
       SET status=$2, jid=COALESCE($3,jid),
           phone_number=CASE WHEN $3 IS NULL THEN phone_number ELSE split_part($3,'@',1) END,
           last_connected_at=CASE WHEN $2='connected' THEN now() ELSE last_connected_at END,
           updated_at=now()
     WHERE id=$1`,
    [accountId, status, jid]
  );
}

export async function purgeAuthState(accountId) {
  return serialWrite(async () => {
    // Invalidate every save callback created by the socket being logged out.
    authGenerations.set(accountId, generationFor(accountId) + 1);
    const client = await pool().connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM whatsapp_auth_keys WHERE account_id=$1', [accountId]);
      await client.query('DELETE FROM whatsapp_auth_credentials WHERE account_id=$1', [accountId]);
      await client.query(
        "UPDATE whatsapp_accounts SET status='logged_out', jid=NULL, session_reference=NULL, logged_out_at=now(), updated_at=now() WHERE id=$1",
        [accountId]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });
}
