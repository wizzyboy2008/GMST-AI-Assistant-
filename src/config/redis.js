import 'dotenv/config';
import { createClient } from 'redis';

let client;

export function getRedisClient() {
  if (client) return client;

  const host = process.env.REDIS_HOST;
  const port = Number(process.env.REDIS_PORT);
  const username = process.env.REDIS_USERNAME || 'default';
  const password = process.env.REDIS_PASSWORD;
  const tlsEnabled = process.env.REDIS_TLS === 'true';

  if (!host || !Number.isInteger(port) || port <= 0 || !password) {
    throw new Error(
      'Redis configuration is incomplete. Set REDIS_HOST, REDIS_PORT, and REDIS_PASSWORD.'
    );
  }

  client = createClient({
    username,
    password,
    socket: {
      host,
      port,
      ...(tlsEnabled ? { tls: true } : {})
    }
  });

  client.on('error', (error) => {
    console.error('Redis client error:', error.message);
  });

  return client;
}

export async function connectRedis() {
  const redis = getRedisClient();
  if (!redis.isOpen) {
    await redis.connect();
  }
  return redis;
}

export async function checkRedisHealth() {
  const redis = await connectRedis();
  const pong = await redis.ping();
  return { ok: pong === 'PONG', response: pong };
}
