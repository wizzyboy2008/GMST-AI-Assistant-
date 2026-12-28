import 'dotenv/config';
import Fastify from 'fastify';
import { whatsapp } from './whatsapp/manager.js';
import { checkDatabaseHealth } from './config/database.js';

export function buildServer() {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL || 'info' } });
  const token = process.env.BOT_CONTROL_TOKEN;

  app.get('/health', async () => ({ ok: true, service: 'gmst-whatsapp-bot' }));
  app.addHook('preHandler', async (request, reply) => {
    if (request.url === '/health') return;
    if (!token) return reply.code(503).send({ error: 'BOT_CONTROL_TOKEN is not configured.' });
    if (request.headers.authorization !== `Bearer ${token}`) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
  });

  app.get('/api/status', async () => whatsapp.status());
  app.get('/api/health/database', async () => checkDatabaseHealth());
  app.post('/api/whatsapp/connect', async (_request, reply) => {
    try { return await whatsapp.start(); }
    catch (error) { return reply.code(500).send({ error: error.message }); }
  });
  app.post('/api/whatsapp/pair-code', async (request, reply) => {
    try {
      const code = await whatsapp.requestPairingCode(request.body?.phoneNumber);
      return { code };
    } catch (error) { return reply.code(400).send({ error: error.message }); }
  });
  app.post('/api/whatsapp/logout', async (_request, reply) => {
    try { return await whatsapp.logout(); }
    catch (error) { return reply.code(500).send({ error: error.message }); }
  });
  return app;
}
