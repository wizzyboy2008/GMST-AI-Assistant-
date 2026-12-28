import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

let pool;

export function getDatabasePool() {
  if (pool) return pool;

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing. Add the Neon connection string to your environment.');
  }

  const databaseUrl = new URL(process.env.DATABASE_URL);
  // Prefer Neon's PgBouncer endpoint so concurrent WhatsApp auth-key reads/writes
  // do not exhaust the small direct-connection pool.
  databaseUrl.hostname = databaseUrl.hostname.replace(
    /^(ep-[^.]+)(\.c-.*\.aws\.neon\.tech)$/,
    (host, endpoint, suffix) => endpoint.endsWith('-pooler') ? host : `${endpoint}-pooler${suffix}`
  );

  pool = new Pool({
    connectionString: databaseUrl.toString(),
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 20_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ssl: { rejectUnauthorized: true }
  });

  pool.on('error', (error) => {
    console.error('Unexpected PostgreSQL pool error:', error.message);
  });

  return pool;
}

export async function checkDatabaseHealth() {
  const db = getDatabasePool();
  const result = await db.query(
    'SELECT current_database() AS database_name, current_user AS database_user, version() AS postgres_version, now() AS checked_at'
  );
  return result.rows[0];
}
