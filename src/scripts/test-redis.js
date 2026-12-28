import 'dotenv/config';
import { connectRedis } from '../config/redis.js';

const testKey = 'gmst:health-check';

try {
  const redis = await connectRedis();
  const value = `connected-${new Date().toISOString()}`;

  await redis.set(testKey, value, { EX: 60 });
  const stored = await redis.get(testKey);
  const pong = await redis.ping();

  if (stored !== value || pong !== 'PONG') {
    throw new Error('Redis read/write health check did not match.');
  }

  console.log('Redis connection successful.');
  console.log('PING:', pong);
  console.log('SET/GET: successful');
} catch (error) {
  console.error('Redis connection test failed:', error.message);
  process.exitCode = 1;
} finally {
  // The client is closed by process exit after the short health-check script.
  process.exit();
}
