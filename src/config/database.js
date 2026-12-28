import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

let pool;

export function getDatabasePool() {
  if (pool) return pool;

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing. Add the Neon connection string to your environment.');
  }

  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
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
