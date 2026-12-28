import 'dotenv/config';
import Fastify from 'fastify';
import { whatsapp } from './whatsapp/manager.js';
import { checkDatabaseHealth } from './config/database.js';

const pairingPage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GMST WhatsApp Pairing</title><style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#0b1220;color:#e5e7eb}*{box-sizing:border-box}body{margin:0;padding:24px;min-height:100vh;display:grid;place-items:center}main{width:min(100%,520px);background:#111c2e;border:1px solid #26354d;border-radius:18px;padding:24px}h1{font-size:24px;margin:0 0 8px}p,small{color:#aab8cc;line-height:1.5}label{display:block;margin:16px 0 6px;font-size:14px}input,button{width:100%;padding:13px;border-radius:10px;border:1px solid #3a4b64;background:#0b1220;color:#fff;font:inherit}button{background:#2563eb;border:0;font-weight:650;margin-top:12px;cursor:pointer}button.secondary{background:#26354d}#qr{display:none;width:min(100%,300px);margin:20px auto;background:white;padding:12px;border-radius:12px}#status{padding:12px;border-radius:10px;background:#0b1220;color:#b8c7dc;white-space:pre-wrap}
</style></head><body><main><h1>GMST WhatsApp Pairing</h1><p>Enter the private control token to link GMST WhatsApp using QR or phone-number pairing.</p><label for="token">Control token</label><input id="token" type="password" autocomplete="off" placeholder="Paste private control token"><button id="save">Unlock pairing controls</button><section id="controls" hidden><div id="status">Checking connection…</div><img id="qr" alt="WhatsApp QR code"><button class="secondary" id="refresh">Refresh status</button><label for="phone">Phone number with country code</label><input id="phone" inputmode="tel" placeholder="2347XXXXXXXX"><button id="pair">Generate pairing code</button><div id="paircode" style="margin-top:12px;font-size:22px;text-align:center;letter-spacing:3px"></div></section><small>Keep the control token private. Do not share this page while unlocked.</small></main><script>
const el=id=>document.getElementById(id),controls=el('controls'),statusBox=el('status'),qr=el('qr'),paircode=el('paircode');let token=sessionStorage.getItem('gmst_control_token')||'';el('token').value=token;
async function api(path,method='GET',body){const r=await fetch(path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||'Request failed: '+r.status);return d}
async function refresh(){try{const s=await api('/api/status');statusBox.textContent='WhatsApp state: '+s.state+(s.account?'\nAccount: '+(s.account.jid||s.account.id):'\nAccount record pending');if(s.qr){qr.src=s.qr;qr.style.display='block'}else{qr.removeAttribute('src');qr.style.display='none'}if(s.pairingCode)paircode.textContent='Pairing code: '+s.pairingCode}catch(e){statusBox.textContent=e.message}}
el('save').onclick=async()=>{token=el('token').value.trim();if(!token){statusBox.textContent='Enter the control token first';return}sessionStorage.setItem('gmst_control_token',token);controls.hidden=false;await refresh()};el('refresh').onclick=refresh;
el('pair').onclick=async()=>{try{const r=await api('/api/whatsapp/pair-code','POST',{phoneNumber:el('phone').value.trim()});paircode.textContent='Pairing code: '+r.code}catch(e){paircode.textContent=e.message}};
if(token){controls.hidden=false;refresh()}setInterval(()=>{if(token&&!controls.hidden)refresh()},3000);
</script></body></html>`;

export function buildServer() {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL || 'info' } });
  const token = process.env.BOT_CONTROL_TOKEN;
  app.get('/health', async () => ({ ok: true, service: 'gmst-whatsapp-bot' }));
  app.get('/', async (_request, reply) => reply.type('text/html; charset=utf-8').send(pairingPage));
  app.get('/pair', async (_request, reply) => reply.type('text/html; charset=utf-8').send(pairingPage));
  app.addHook('preHandler', async (request, reply) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/health' || pathname === '/' || pathname === '/pair') return;
    if (!token) return reply.code(503).send({ error: 'BOT_CONTROL_TOKEN is not configured.' });
    if (request.headers.authorization !== `Bearer ${token}`) return reply.code(401).send({ error: 'Unauthorized' });
  });
  app.get('/api/status', async () => whatsapp.status());
  app.get('/api/health/database', async () => checkDatabaseHealth());
  app.post('/api/whatsapp/connect', async (_request, reply) => {
    try { return await whatsapp.start(); } catch (error) { return reply.code(500).send({ error: error.message }); }
  });
  app.post('/api/whatsapp/pair-code', async (request, reply) => {
    try { return { code: await whatsapp.requestPairingCode(request.body?.phoneNumber) }; }
    catch (error) { return reply.code(400).send({ error: error.message }); }
  });
  app.post('/api/whatsapp/logout', async (_request, reply) => {
    try { return await whatsapp.logout(); } catch (error) { return reply.code(500).send({ error: error.message }); }
  });
  return app;
}
