import 'dotenv/config';
import { buildServer } from './server.js';
import { whatsapp } from './whatsapp/manager.js';
import { getDatabasePool } from './config/database.js';

const app = buildServer();
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

try {
  await app.listen({ port, host });
  console.log(`GMST bot API listening on ${host}:${port}`);
  if (process.env.WHATSAPP_AUTO_CONNECT !== 'false') {
    await whatsapp.start();
  }
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down without deleting WhatsApp credentials.`);
  try {
    await app.close();
    if (whatsapp.sock) whatsapp.sock.end(undefined);
    await getDatabasePool().end();
  } finally {
    process.exit(0);
  }
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
