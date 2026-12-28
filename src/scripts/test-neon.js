import 'dotenv/config';
import { checkDatabaseHealth, getDatabasePool } from '../config/database.js';

try {
  const info = await checkDatabaseHealth();
  console.log('Neon PostgreSQL connection successful.');
  console.log('Database:', info.database_name);
  console.log('PostgreSQL:', info.postgres_version);
  console.log('Checked at:', info.checked_at);
} catch (error) {
  console.error('Neon connection test failed:', error.message);
  process.exitCode = 1;
} finally {
  const pool = getDatabasePool();
  await pool.end().catch(() => {});
}
