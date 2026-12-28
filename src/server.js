import 'dotenv/config';
import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import Fastify from 'fastify';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import ffmpegPath from 'ffmpeg-static';
import { whatsapp } from './whatsapp/manager.js';
import { checkDatabaseHealth, getDatabasePool } from './config/database.js';
import { dashboardPage } from './dashboard/page.js';

async function toWhatsAppVoiceNote(inputBuffer, inputMimeType) {
  if (!ffmpegPath) throw new Error('Audio conversion is unavailable on this server.');
  const args = [
    '-hide_banner', '-loglevel', 'error',
    '-i', 'pipe:0',
    '-vn', '-ac', '1', '-ar', '48000',
    '-c:a', 'libopus', '-b:a', '32k',
    '-application', 'voip', '-f', 'ogg', 'pipe:1'
  ];
  const child = spawn(ffmpegPath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  const chunks = [];
  let stderr = '';
  child.stdout.on('data', chunk => chunks.push(chunk));
  child.stderr.on('data', chunk => { stderr += chunk.toString(); });
  child.stdin.end(inputBuffer);
  const [code] = await once(child, 'close');
  if (code !== 0) throw new Error('Voice-note audio conversion failed: ' + stderr.slice(-500));
  const output = Buffer.concat(chunks);
  if (!output.length) throw new Error('Voice-note conversion returned empty audio.');
  return output;
}

const pairingPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#090909"><title>GMST • WhatsApp Link</title>
<style>
:root{color-scheme:dark;--bg:#080909;--panel:rgba(25,27,27,.72);--line:rgba(210,215,215,.15);--ash:#c5c9c8;--muted:#858b89;--white:#f4f6f5;--good:#a8c7b2;--bad:#e3a4a4}
*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:28px 16px;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 5%,#292d2c 0,#121414 34%,#080909 76%);font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--white)}
body:before{content:"";position:fixed;inset:0;pointer-events:none;background:linear-gradient(120deg,transparent 30%,rgba(255,255,255,.025),transparent 70%);opacity:.7}
.shell{width:min(100%,470px);position:relative}.brand{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 0 24px}.mark{width:46px;height:46px;border:1px solid rgba(225,230,228,.55);border-radius:15px;display:grid;place-items:center;background:linear-gradient(145deg,#343837,#111313);box-shadow:0 8px 30px #0009,inset 0 1px #ffffff25;color:#e4e8e6;font-size:14px;font-weight:800;letter-spacing:-1px}.brandname{font-size:19px;font-weight:750;letter-spacing:3px}.brandtag{font-size:9px;color:#929997;letter-spacing:3px;margin-top:3px}
.panel{padding:27px;border:1px solid var(--line);border-radius:25px;background:linear-gradient(145deg,rgba(39,42,41,.78),rgba(14,16,16,.83));box-shadow:0 24px 80px #0009,inset 0 1px rgba(255,255,255,.08);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px)}
.eyebrow{font-size:10px;letter-spacing:2.8px;color:#a4aaa8;text-transform:uppercase;margin:0 0 10px}.heading{font-size:27px;letter-spacing:-1px;line-height:1.15;margin:0}.intro{font-size:13px;line-height:1.7;color:#a3aaa7;margin:10px 0 24px}
label{display:block;color:#c8cecb;font-size:11px;letter-spacing:.7px;margin:17px 0 8px}input{width:100%;height:49px;padding:0 14px;border-radius:12px;border:1px solid #454b49;background:rgba(5,7,7,.65);color:#f5f7f6;font:inherit;font-size:14px;outline:none;transition:border .2s,box-shadow .2s}input:focus{border-color:#aeb6b2;box-shadow:0 0 0 3px #b9c1bd18}input::placeholder{color:#626966}
button{width:100%;height:49px;border:1px solid #d7ddda;border-radius:12px;background:linear-gradient(135deg,#d8ddda,#aeb5b1);color:#101312;font:inherit;font-size:13px;font-weight:750;letter-spacing:.3px;margin-top:14px;cursor:pointer;transition:transform .18s,filter .18s;box-shadow:0 7px 24px #0005}button:active{transform:scale(.985)}button:disabled{opacity:.55;cursor:wait}.subbtn{background:rgba(255,255,255,.055);border:1px solid #525957;color:#dce1de;box-shadow:none}
.status{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:13px;background:rgba(0,0,0,.25);padding:13px 14px;margin:20px 0 14px;font-size:12px;color:#c3cac6;line-height:1.5}.dot{width:8px;height:8px;border-radius:50%;background:#8b9290;box-shadow:0 0 12px currentColor;flex:none}.dot.good{background:#9cc6a9;color:#9cc6a9}.dot.bad{background:#d88e8e;color:#d88e8e}
#qrwrap{display:none;text-align:center;margin:18px 0;padding:18px;border-radius:16px;background:#f5f5f2}#qr{display:block;width:min(100%,260px);margin:auto}#qrhint{color:#343937;font-size:11px;margin:12px 0 0}
#paircode{margin-top:12px;padding:14px;border:1px solid var(--line);border-radius:12px;text-align:center;color:#f1f3f2;font-size:22px;font-weight:800;letter-spacing:4px;display:none}
.hidden{display:none!important}.foot{color:#737a77;text-align:center;font-size:10px;line-height:1.6;margin:17px 8px 0}.divider{height:1px;background:var(--line);margin:21px 0}.section-title{font-size:12px;font-weight:700;color:#e4e8e6}.hint{font-size:11px;color:#858d89;line-height:1.6;margin:8px 0 0}
@media(max-width:420px){body{padding:18px 13px}.panel{padding:22px 19px;border-radius:21px}.heading{font-size:24px}}
</style></head>
<body><main class="shell">
<header class="brand"><div class="mark">GM</div><div><div class="brandname">GMST</div><div class="brandtag">AI ASSISTANT</div></div></header>
<section class="panel">
<p class="eyebrow">SECURE DEVICE LINK</p><h1 class="heading">Connect your<br>WhatsApp account.</h1>
<p class="intro">Pair your WhatsApp with GMST securely. Choose QR scanning or a phone-number pairing code.</p>
<div id="auth">
<label for="token">PAIRING PASSWORD</label><input id="token" type="password" autocomplete="off" placeholder="Enter your password">
<button id="unlock" type="button">Unlock pairing controls</button>
</div>
<section id="controls" class="hidden">
<div class="status"><span id="dot" class="dot"></span><span id="status">Waiting for connection status…</span></div>
<div id="qrwrap"><img id="qr" alt="WhatsApp pairing QR code"><p id="qrhint">Open WhatsApp → Linked devices → Link a device</p></div>
<button id="refresh" class="subbtn" type="button">Refresh connection status</button>
<button id="openDashboard" class="subbtn" type="button">Open Phase B dashboard ↗</button>
<div class="divider"></div>
<div class="section-title">PAIR WITH PHONE NUMBER</div>
<p class="hint">Enter the WhatsApp number including country code, without spaces.</p>
<label for="phone">PHONE NUMBER</label><input id="phone" inputmode="numeric" autocomplete="tel" placeholder="234XXXXXXXXXX">
<button id="pair" type="button">Generate pairing code</button><div id="paircode"></div>
</section>
</section>
<p class="foot">GMST • PRIVATE CONNECTION PORTAL<br>Keep your password confidential.</p>
</main>
<script>
(function(){
const el=function(id){return document.getElementById(id)};
const auth=el('auth'),controls=el('controls'),tokenInput=el('token'),status=el('status'),dot=el('dot'),qrwrap=el('qrwrap'),qr=el('qr'),paircode=el('paircode');
let token=localStorage.getItem('gmst_pairing_password')||sessionStorage.getItem('gmst_pairing_password')||'',poller=null;
if(token)localStorage.setItem('gmst_pairing_password',token);
tokenInput.value=token;
function setStatus(message,type){status.textContent=message;dot.className='dot'+(type?' '+type:'')}
async function api(path,method,body){
 const headers={'Authorization':'Bearer '+token};if(body!==undefined)headers['Content-Type']='application/json';
 const response=await fetch(path,{method:method||'GET',headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
 const data=await response.json().catch(function(){return {error:'Server returned an unreadable response ('+response.status+').'}});
 if(!response.ok)throw new Error(data.error||'Request failed ('+response.status+').');
 return data;
}
async function refresh(){
 try{
  const data=await api('/api/status');
  const state=data.state||'unknown';
  setStatus('WhatsApp status: '+state,state==='connected'?'good':state==='error'?'bad':'');
  if(data.qr){qr.src=data.qr;qrwrap.style.display='block'}else{qr.removeAttribute('src');qrwrap.style.display='none'}
  if(data.pairingCode){paircode.textContent=data.pairingCode;paircode.style.display='block'}
 }catch(error){setStatus(error.message,'bad')}
}
async function unlock(){
 const value=tokenInput.value.trim();
 if(!value){setStatus('Enter the private password first.','bad');tokenInput.focus();return}
 token=value;localStorage.setItem('gmst_pairing_password',token);
 const button=el('unlock');button.disabled=true;button.textContent='Connecting…';
 controls.classList.remove('hidden');
 setStatus('Starting WhatsApp connection…','');
 try{await api('/api/whatsapp/connect','POST');await refresh()}
 catch(error){setStatus(error.message,'bad')}
 finally{button.disabled=false;button.textContent='Unlock pairing controls'}
 if(poller)clearInterval(poller);poller=setInterval(refresh,4000);
}
el('unlock').addEventListener('click',unlock);
el('openDashboard').addEventListener('click',async function(){const button=el('openDashboard');button.disabled=true;button.textContent='Opening dashboard…';try{const result=await api('/api/dashboard/entry-ticket','POST');window.location.assign(result.url)}catch(error){setStatus(error.message,'bad');button.disabled=false;button.textContent='Open Phase B dashboard ↗'}});
tokenInput.addEventListener('keydown',function(event){if(event.key==='Enter')unlock()});
el('refresh').addEventListener('click',async function(){el('refresh').disabled=true;setStatus('Refreshing status…','');await refresh();el('refresh').disabled=false});
el('pair').addEventListener('click',async function(){
 const number=el('phone').value.trim(),button=el('pair');
 if(!number){paircode.textContent='Enter your phone number first.';paircode.style.display='block';return}
 button.disabled=true;button.textContent='Generating…';paircode.style.display='none';
 try{const result=await api('/api/whatsapp/pair-code','POST',{phoneNumber:number});paircode.textContent=result.code||'No pairing code was returned.';paircode.style.display='block'}
 catch(error){paircode.textContent=error.message;paircode.style.display='block'}
 finally{button.disabled=false;button.textContent='Generate pairing code'}
});
if(token){auth.classList.add('hidden');controls.classList.remove('hidden');refresh();poller=setInterval(refresh,4000)}
})();
</script></body></html>`;

export function buildServer() {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL || 'info' }, bodyLimit: 15 * 1024 * 1024 });
  const pairingPassword = process.env.GMST_PAIRING_PASSWORD;
  const signDashboardToken = (purpose, issuedAt, nonce) => {
    const payload = `${purpose}.${issuedAt}.${nonce}`;
    const signature = createHmac('sha256', pairingPassword || 'unconfigured').update(payload).digest('base64url');
    return `${Buffer.from(payload).toString('base64url')}.${signature}`;
  };
  const verifyDashboardToken = (token, purpose, maxAgeMs) => {
    try {
      const [encoded, signature] = String(token || '').split('.');
      if (!encoded || !signature) return false;
      const payload = Buffer.from(encoded, 'base64url').toString();
      const [actualPurpose, issuedAtText, nonce] = payload.split('.');
      const issuedAt = Number(issuedAtText);
      if (actualPurpose !== purpose || !nonce || !Number.isFinite(issuedAt) || issuedAt > Date.now() + 30000 || Date.now() - issuedAt > maxAgeMs) return false;
      const expected = createHmac('sha256', pairingPassword || 'unconfigured').update(payload).digest();
      const supplied = Buffer.from(signature, 'base64url');
      return supplied.length === expected.length && timingSafeEqual(supplied, expected);
    } catch { return false; }
  };
  app.get('/health', async () => ({ ok: true, service: 'gmst-whatsapp-bot' }));
  app.get('/', async (_request, reply) => reply.type('text/html; charset=utf-8').send(pairingPage));
  app.get('/pair', async (_request, reply) => reply.type('text/html; charset=utf-8').send(pairingPage));
  app.get('/dashboard.js', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    return reply.type('application/javascript; charset=utf-8').send(await readFile(new URL('./dashboard/client.js', import.meta.url), 'utf8'));
  });
  app.get('/dashboard', async (request, reply) => {
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    reply.header('Pragma', 'no-cache');
    reply.header('Expires', '0');
    const ticket = String(request.query?.ticket || '');
    if (ticket) {
      if (!verifyDashboardToken(ticket, 'ticket', 120000)) return reply.code(401).type('text/plain').send('This dashboard link has expired or is invalid. Return to pairing and try again.');
      const session = signDashboardToken('session', Date.now(), randomBytes(18).toString('base64url'));
      reply.header('Set-Cookie', 'gmst_dashboard_session=' + session + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200; Secure');
    }
    return reply.type('text/html; charset=utf-8').send(dashboardPage);
  });
  app.addHook('preHandler', async (request, reply) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/health' || pathname === '/' || pathname === '/pair' || pathname === '/dashboard' || pathname === '/dashboard.js' || pathname === '/api/dashboard/entry-ticket') {
      if (pathname !== '/api/dashboard/entry-ticket') return;
    }
    if (!pairingPassword) return reply.code(503).send({ error: 'Pairing password is not configured.' });
    const cookies = Object.fromEntries(String(request.headers.cookie || '').split(';').map(part => { const i = part.indexOf('='); return i < 0 ? ['', ''] : [part.slice(0, i).trim(), part.slice(i + 1).trim()]; }).filter(([key]) => key));
    const session = cookies.gmst_dashboard_session;
    if (session && verifyDashboardToken(session, 'session', 12 * 60 * 60 * 1000)) return;
    if (request.headers.authorization !== `Bearer ${pairingPassword}`) return reply.code(401).send({ error: 'Incorrect password.' });
  });
  app.post('/api/dashboard/entry-ticket', async (request, reply) => {
    if (!pairingPassword || request.headers.authorization !== `Bearer ${pairingPassword}`) return reply.code(401).send({ error: 'Incorrect password.' });
    const ticket = signDashboardToken('ticket', Date.now(), randomBytes(18).toString('base64url'));
    return { url: '/dashboard?ticket=' + encodeURIComponent(ticket) };
  });
  app.post('/api/dashboard/logout', async (request, reply) => {
    const cookies = Object.fromEntries(String(request.headers.cookie || '').split(';').map(part => { const i = part.indexOf('='); return i < 0 ? ['', ''] : [part.slice(0, i).trim(), part.slice(i + 1).trim()]; }).filter(([key]) => key));
    const session = cookies.gmst_dashboard_session;
    reply.header('Set-Cookie', 'gmst_dashboard_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure');
    return { ok: true };
  });
  app.get('/api/status', async () => whatsapp.status());
  app.get('/api/health/database', async () => checkDatabaseHealth());
  app.get('/api/dashboard/summary', async () => {
    const db = getDatabasePool();
    const result = await db.query(`
      SELECT
        (SELECT COUNT(*)::int FROM chats) AS chats,
        (SELECT COUNT(*)::int FROM chats WHERE chat_type = 'group') AS groups,
        (SELECT COUNT(*)::int FROM contacts) AS contacts,
        (SELECT COUNT(*)::int FROM messages) AS messages,
        (SELECT COUNT(*)::int FROM quizzes) AS quizzes,
        (SELECT COUNT(*)::int FROM scheduled_jobs) AS jobs,
        (SELECT COUNT(*)::int FROM chats WHERE chat_type = 'group' AND COALESCE(is_archived, false) = false) AS "activeGroups"
    `);
    const recent = await db.query(`
      SELECT id, name, whatsapp_chat_jid AS jid, chat_type AS type, last_message_at AS "lastMessageAt"
      FROM chats ORDER BY last_message_at DESC NULLS LAST LIMIT 6
    `);
    return { ...result.rows[0], whatsapp: whatsapp.status(), recentChats: recent.rows };
  });
  app.get('/api/dashboard/chats', async () => {
    const db = getDatabasePool();
    const result = await db.query(`
      SELECT c.id, COALESCE(c.name,ct.display_name,ct.push_name,c.whatsapp_chat_jid) AS name,
             c.whatsapp_chat_jid AS jid, c.chat_type AS type, COALESCE(ct.profile_picture_url,c.profile_picture_url) AS "profilePictureUrl",
             COALESCE(c.unread_count, 0)::int AS unread, c.last_message_at AS "lastMessageAt",
             (SELECT m.body FROM messages m WHERE m.chat_id=c.id AND m.deleted_at IS NULL ORDER BY m.sent_at DESC NULLS LAST LIMIT 1) AS "lastMessage"
      FROM chats c LEFT JOIN contacts ct ON ct.whatsapp_jid=c.whatsapp_chat_jid
      ORDER BY c.last_message_at DESC NULLS LAST LIMIT 100
    `);
    if (whatsapp.status().state === 'connected' && whatsapp.sock) {
      const missingPictures = result.rows.filter(row => !row.profilePictureUrl).slice(0, 30);
      await Promise.all(missingPictures.map(async row => {
        try {
          const picture = await whatsapp.sock.profilePictureUrl(row.jid, 'image');
          if (picture) {
            row.profilePictureUrl = picture;
            await db.query('UPDATE chats SET profile_picture_url=$2,updated_at=now() WHERE id=$1', [row.id, picture]);
            if (row.type === 'private') {
              await db.query('UPDATE contacts SET profile_picture_url=$2,updated_at=now() WHERE whatsapp_jid=$1', [row.jid, picture]);
            }
          }
        } catch {}
      }));
    }
    return { items: result.rows };
  });
  app.get('/api/dashboard/groups', async () => {
    const db = getDatabasePool();
    const result = await db.query(`
      SELECT c.id, c.name, c.whatsapp_chat_jid AS jid,
             COUNT(gp.id) FILTER (WHERE gp.removed_at IS NULL)::int AS participants,
             COALESCE(gs.welcome_enabled, false) AS welcome,
             COALESCE(gs.anti_link_enabled, false) AS "antiLink",
             gs.updated_at AS "updatedAt"
      FROM chats c
      LEFT JOIN group_participants gp ON gp.chat_id = c.id
      LEFT JOIN group_settings gs ON gs.chat_id = c.id
      WHERE c.chat_type = 'group'
      GROUP BY c.id, gs.chat_id
      ORDER BY c.name NULLS LAST LIMIT 100
    `);
    return { items: result.rows };
  });

  app.get('/api/dashboard/contacts', async (request) => {
    const db = getDatabasePool();
    const q = String(request.query?.q || '').trim();
    const result = await db.query(
      `SELECT id, whatsapp_jid AS jid, phone_number AS phone, display_name AS name,
              push_name AS "pushName", is_business AS "isBusiness", last_synced_at AS "lastSyncedAt"
       FROM contacts
       WHERE $1 = '' OR COALESCE(display_name,'') ILIKE '%' || $1 || '%'
          OR COALESCE(push_name,'') ILIKE '%' || $1 || '%'
          OR COALESCE(phone_number,'') ILIKE '%' || $1 || '%'
          OR whatsapp_jid ILIKE '%' || $1 || '%'
       ORDER BY COALESCE(display_name,push_name,phone_number,whatsapp_jid) LIMIT 200`,
      [q]
    );
    return { items: result.rows };
  });
  app.get('/api/dashboard/chats/:chatId/messages', async (request, reply) => {
    const db = getDatabasePool();
    const result = await db.query(
      `SELECT m.id, m.whatsapp_message_id AS "messageId", m.sender_jid AS sender,
              COALESCE(ct.display_name,ct.push_name,ct.phone_number,m.sender_jid) AS "senderName",
              body, message_type AS type, from_me AS "fromMe", sent_at AS "sentAt",
              ma.id AS "mediaId", ma.original_filename AS "fileName", ma.mime_type AS "mimeType",
              ma.metadata->>'caption' AS caption,
              m.raw_metadata->>'quotedMessageId' AS "quotedMessageId",
              m.raw_metadata->>'quotedMessageBody' AS "quotedMessageBody",
              m.raw_metadata->>'quotedSenderName' AS "quotedSenderName",
              m.raw_metadata->>'quotedType' AS "quotedType"
       FROM messages m LEFT JOIN contacts ct ON ct.whatsapp_jid=m.sender_jid
       LEFT JOIN media_assets ma ON ma.message_id=m.id
       WHERE m.chat_id=$1 AND m.deleted_at IS NULL
       ORDER BY m.sent_at DESC NULLS LAST LIMIT 100`,
      [request.params.chatId]
    );
    return { items: result.rows.reverse().map(row => ({
      ...row,
      mediaUrl: row.mediaId ? '/api/dashboard/media/' + row.mediaId : null
    })) };
  });
  app.get('/api/dashboard/media/:mediaId', async (request, reply) => {
    const db = getDatabasePool();
    const result = await db.query(
      'SELECT content,mime_type,original_filename FROM media_assets WHERE id=$1 AND content IS NOT NULL',
      [request.params.mediaId]
    );
    if (!result.rowCount) return reply.code(404).send({ error: 'Media not found.' });
    const item = result.rows[0];
    const inline = ['image/','audio/','video/'].some(prefix => String(item.mime_type || '').startsWith(prefix));
    reply.header('Content-Type', item.mime_type || 'application/octet-stream');
    reply.header('Content-Disposition', (inline ? 'inline' : 'attachment') + '; filename="' + String(item.original_filename || 'attachment').replace(/["\\\r\n]/g, '_') + '"');
    reply.header('Cache-Control', 'private, max-age=3600');
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(item.content);
  });
  app.post('/api/dashboard/chats/:chatId/messages', async (request, reply) => {
    const input = request.body || {};
    const kind = String(input.kind || 'text');
    const text = String(input.text || input.caption || '').trim();
    if (whatsapp.status().state !== 'connected' || !whatsapp.sock) {
      return reply.code(409).send({ error: 'WhatsApp is not connected.' });
    }
    if (kind === 'text' && (!text || text.length > 4000)) {
      return reply.code(400).send({ error: 'Message must contain 1–4000 characters.' });
    }
    const db = getDatabasePool();
    const chat = await db.query('SELECT id, whatsapp_chat_jid FROM chats WHERE id=$1', [request.params.chatId]);
    if (!chat.rowCount) return reply.code(404).send({ error: 'Chat not found.' });

    let content;
    let storedType = 'text';
    let storedBody = text;
    let metadata = {};
    let quoted = null;
    const quotedMessageId = String(input.quotedMessageId || '').trim();
    if (quotedMessageId) {
      const quoteResult = await db.query(
        `SELECT m.whatsapp_message_id,m.sender_jid,m.from_me,m.body,m.message_type,
                COALESCE(ct.display_name,ct.push_name,ct.phone_number,m.sender_jid) AS sender_name
         FROM messages m LEFT JOIN contacts ct ON ct.whatsapp_jid=m.sender_jid
         WHERE m.id=$1 AND m.chat_id=$2 AND m.deleted_at IS NULL`,
        [quotedMessageId, chat.rows[0].id]
      );
      if (!quoteResult.rowCount || !quoteResult.rows[0].whatsapp_message_id) {
        return reply.code(400).send({ error: 'The message you are replying to is no longer available.' });
      }
      const q = quoteResult.rows[0];
      const quoteText = q.body || (q.message_type === 'image' ? '[Image]' : q.message_type === 'video' ? '[Video]' : q.message_type === 'audio' ? '[Voice note]' : q.message_type === 'file' ? '[File]' : '[Message]');
      quoted = {
        key: {
          remoteJid: chat.rows[0].whatsapp_chat_jid,
          fromMe: Boolean(q.from_me),
          id: q.whatsapp_message_id,
          ...(q.sender_jid ? { participant: q.sender_jid } : {})
        },
        message: { conversation: quoteText }
      };
      metadata.quotedMessageId = quotedMessageId;
      metadata.quotedMessageBody = quoteText;
      metadata.quotedSenderName = q.sender_name || q.sender_jid || 'Participant';
      metadata.quotedType = q.message_type || 'text';
    }
    let mentionJids = [];
    if (Array.isArray(input.mentions) && input.mentions.length) {
      const candidates = [...new Set(input.mentions.map(value => String(value).trim()).filter(value => /^\d+@(?:s\.whatsapp\.net|lid)$/.test(value)))].slice(0, 20);
      if (candidates.length) {
        const groupCheck = await db.query(
          "SELECT 1 FROM chats WHERE id=$1 AND chat_type='group'",
          [chat.rows[0].id]
        );
        if (groupCheck.rowCount) {
          const valid = await db.query(
            'SELECT participant_jid FROM group_participants WHERE chat_id=$1 AND participant_jid=ANY($2::text[]) AND removed_at IS NULL',
            [chat.rows[0].id, candidates]
          );
          mentionJids = valid.rows.map(row => row.participant_jid);
        }
      }
    }
    if (kind === 'text') {
      content = { text, ...(mentionJids.length ? { mentions: mentionJids } : {}) };
    } else {
      const allowedKinds = ['image', 'video', 'audio', 'file'];
      if (!allowedKinds.includes(kind)) return reply.code(400).send({ error: 'Unsupported attachment type.' });
      const mimeType = String(input.mimeType || 'application/octet-stream').slice(0, 120);
      const fileName = String(input.fileName || (kind === 'audio' ? 'Voice note' : 'attachment')).slice(0, 180);
      const encoded = String(input.data || '');
      if (!encoded || encoded.length > 14 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
        return reply.code(400).send({ error: 'Attachment is empty or exceeds the 10 MB limit.' });
      }
      const buffer = Buffer.from(encoded, 'base64');
      if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
        return reply.code(400).send({ error: 'Attachment exceeds the 10 MB limit.' });
      }
      metadata = { fileName, mimeType, caption: text || null };
      if (kind === 'image') {
        content = { image: buffer, mimetype: mimeType, ...(text ? { caption: text } : {}) };
        storedBody = '[Image: ' + fileName + ']';
      } else if (kind === 'video') {
        content = { video: buffer, mimetype: mimeType, ...(text ? { caption: text } : {}) };
        storedBody = '[Video: ' + fileName + ']';
      } else if (kind === 'audio') {
        const voiceBuffer = await toWhatsAppVoiceNote(buffer, mimeType);
        content = { audio: voiceBuffer, mimetype: 'audio/ogg; codecs=opus', ptt: true };
        metadata.originalMimeType = mimeType;
        metadata.transcodedMimeType = 'audio/ogg; codecs=opus';
        storedBody = '[Voice note]';
      } else {
        content = { document: buffer, mimetype: mimeType, fileName, ...(text ? { caption: text } : {}) };
        storedBody = '[File: ' + fileName + ']';
      }
      storedType = kind;
    }
    const sent = await whatsapp.sock.sendMessage(chat.rows[0].whatsapp_chat_jid, content, quoted ? { quoted } : undefined);
    const saved = await db.query(
      `INSERT INTO messages (whatsapp_message_id,chat_id,sender_jid,message_type,body,from_me,sent_at,raw_metadata)
       VALUES ($1,$2,$3,$4,$5,true,now(),$6::jsonb)
       ON CONFLICT (chat_id,whatsapp_message_id) DO NOTHING
       RETURNING id`,
      [sent?.key?.id || null, chat.rows[0].id, whatsapp.sock.user?.id || null, storedType, storedBody, JSON.stringify({ ...metadata, mentions: mentionJids })]
    );
    const messageId = saved.rows[0]?.id;
    if (kind !== 'text' && messageId) {
      await db.query(
        `INSERT INTO media_assets
          (message_id,storage_key,original_filename,mime_type,file_size_bytes,content,metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
        [messageId, 'db:' + randomBytes(16).toString('hex'), metadata.fileName, metadata.mimeType,
         Buffer.from(input.data, 'base64').length, Buffer.from(input.data, 'base64'),
         JSON.stringify({ kind, caption: text || null })]
      );
    }
    await db.query('UPDATE chats SET last_message_at=now(),updated_at=now() WHERE id=$1', [chat.rows[0].id]);
    return { ok: true, messageId };
  });
  app.get('/api/dashboard/groups/:chatId', async (request, reply) => {
    const db = getDatabasePool();
    const group = await db.query(
      `SELECT c.id,c.name,c.description,c.whatsapp_chat_jid AS jid,
              COALESCE(gs.welcome_enabled,false) AS "welcomeEnabled",
              COALESCE(gs.anti_link_enabled,false) AS "antiLinkEnabled",
              COALESCE(gs.delete_links_immediately,true) AS "deleteLinksImmediately",
              COALESCE(gs.warn_before_sanction,false) AS "warnBeforeSanction",
              COALESCE(gs.welcome_message,'') AS "welcomeMessage",
              COALESCE(gs.rules_message,'') AS "rulesMessage",
              COALESCE(gs.allowed_domains,ARRAY[]::text[]) AS "allowedDomains",
              COALESCE(gs.settings->>'goodbye_enabled','true') <> 'false' AS "goodbyeEnabled",
              COALESCE(gs.settings->>'goodbye_message','') AS "goodbyeMessage"
       FROM chats c LEFT JOIN group_settings gs ON gs.chat_id=c.id
       WHERE c.id=$1 AND c.chat_type='group'`,
      [request.params.chatId]
    );
    if (!group.rowCount) return reply.code(404).send({ error: 'Group not found.' });
    const participants = await db.query(
      `SELECT gp.id,gp.participant_jid AS jid,gp.role,gp.is_bot AS "isBot",
              gp.joined_at AS "joinedAt",gp.removed_at AS "removedAt",
              COALESCE(NULLIF(ct.display_name,''),NULLIF(ct.push_name,'')) AS name,
              ct.phone_number AS phone
       FROM group_participants gp
       LEFT JOIN contacts ct ON ct.id=gp.contact_id OR ct.whatsapp_jid=gp.participant_jid OR ct.whatsapp_lid=gp.participant_jid
       WHERE gp.chat_id=$1 AND gp.removed_at IS NULL
       ORDER BY name NULLS LAST, gp.participant_jid LIMIT 5000`,
      [request.params.chatId]
    );
    let participantItems=participants.rows.map(member=>({...member}));
    if (whatsapp.sock && whatsapp.status().state === 'connected') {
      try {
        const metadata=await whatsapp.sock.groupMetadata(group.rows[0].jid);
        const liveByJid=new Map();
        const livePhones=[];
        for (const member of metadata.participants||[]) {
          const label=member.notify||member.name||member.verifiedName||member.pushName||null;
          const phoneJid=member.phoneNumber||null;
          const phone=typeof phoneJid==='string'?phoneJid.split('@')[0].replace(/[^0-9]/g,''):'';
          if(phone)livePhones.push(phone);
          const item={label,phone};
          if(member.id)liveByJid.set(member.id,item);
          if(member.lid)liveByJid.set(member.lid,item);
          if(phoneJid)liveByJid.set(phoneJid,item);
        }
        const phoneContacts=livePhones.length?await db.query(
          `SELECT whatsapp_jid AS jid,phone_number AS phone,
                  COALESCE(NULLIF(display_name,''),NULLIF(push_name,'')) AS name
           FROM contacts
           WHERE regexp_replace(COALESCE(phone_number,''),'[^0-9]','','g')=ANY($1::text[])
              OR regexp_replace(split_part(COALESCE(whatsapp_jid,''),'@',1),'[^0-9]','','g')=ANY($1::text[])`,
          [livePhones]
        ): {rows:[]};
        const contactsByPhone=new Map();
        for(const contact of phoneContacts.rows){
          const digits=String(contact.phone||contact.jid||'').split('@')[0].replace(/[^0-9]/g,'');
          if(digits)contactsByPhone.set(digits,contact);
        }
        participantItems=participantItems.map(member=>{
          const live=liveByJid.get(member.jid)||{};
          const phone=live.phone||String(member.phone||'').replace(/[^0-9]/g,'');
          const contact=phone?contactsByPhone.get(phone):null;
          return {...member,name:live.label||member.name||contact?.name||null,phone:phone||member.phone||contact?.phone||null};
        }).sort((x,y)=>String(x.name||x.phone||'').localeCompare(String(y.name||y.phone||'')));
      } catch(error) {
        request.log.warn({err:error,chatId:request.params.chatId},'Live group participant names unavailable; using saved contacts');
      }
    }
    // Internal LID/JID values are identifiers, never display names.
    participantItems=participantItems.map(member=>({...member,name:member.name||null,phone:member.phone||null}));
    return { group: group.rows[0], participants: participantItems };
  });
  app.patch('/api/dashboard/groups/:chatId/settings', async (request, reply) => {
    const db = getDatabasePool();
    const input = request.body || {};
    const allowed = ['welcomeEnabled','antiLinkEnabled','deleteLinksImmediately','warnBeforeSanction','welcomeMessage','rulesMessage','goodbyeEnabled','goodbyeMessage','allowedDomains'];
    if (!Object.keys(input).length || Object.keys(input).some(key => !allowed.includes(key))) {
      return reply.code(400).send({ error: 'Unsupported or empty group settings update.' });
    }
    const exists = await db.query("SELECT id FROM chats WHERE id=$1 AND chat_type='group'", [request.params.chatId]);
    if (!exists.rowCount) return reply.code(404).send({ error: 'Group not found.' });
    await db.query('INSERT INTO group_settings (chat_id) VALUES ($1) ON CONFLICT (chat_id) DO NOTHING', [request.params.chatId]);
    const sets = [];
    const values = [request.params.chatId];
    const fields = {
      welcomeEnabled: 'welcome_enabled',
      antiLinkEnabled: 'anti_link_enabled',
      deleteLinksImmediately: 'delete_links_immediately',
      warnBeforeSanction: 'warn_before_sanction',
      welcomeMessage: 'welcome_message',
      rulesMessage: 'rules_message',
      allowedDomains: 'allowed_domains'
    };
    for (const [key, column] of Object.entries(fields)) {
      if (!Object.hasOwn(input, key)) continue;
      const value = input[key];
      if (['welcomeEnabled','antiLinkEnabled','deleteLinksImmediately','warnBeforeSanction'].includes(key) && typeof value !== 'boolean') {
        return reply.code(400).send({ error: key + ' must be true or false.' });
      }
      if (['welcomeMessage','rulesMessage'].includes(key) && typeof value !== 'string') {
        return reply.code(400).send({ error: key + ' must be text.' });
      }
      if (key === 'allowedDomains' && (!Array.isArray(value) || value.some(item => typeof item !== 'string'))) {
        return reply.code(400).send({ error: 'allowedDomains must be a list of domains.' });
      }
      values.push(key === 'allowedDomains' ? value.map(item => item.toLowerCase().trim()).filter(Boolean) : value);
      sets.push(column + '=' + '$' + values.length);
    }
    if (sets.length) {
      await db.query('UPDATE group_settings SET ' + sets.join(',') + ',updated_at=now() WHERE chat_id=$1', values);
    }
    const settingsPatch = {};
    if (Object.hasOwn(input, 'goodbyeEnabled')) {
      if (typeof input.goodbyeEnabled !== 'boolean') return reply.code(400).send({ error: 'goodbyeEnabled must be true or false.' });
      settingsPatch.goodbye_enabled = input.goodbyeEnabled;
    }
    if (Object.hasOwn(input, 'goodbyeMessage')) {
      if (typeof input.goodbyeMessage !== 'string') return reply.code(400).send({ error: 'goodbyeMessage must be text.' });
      settingsPatch.goodbye_message = input.goodbyeMessage;
    }
    if (Object.keys(settingsPatch).length) {
      await db.query("UPDATE group_settings SET settings=COALESCE(settings,'{}'::jsonb) || $2::jsonb,updated_at=now() WHERE chat_id=$1",
        [request.params.chatId, JSON.stringify(settingsPatch)]);
    }
    return { ok: true };
  });

  app.get('/api/dashboard/moderation', async (request) => {
    const db = getDatabasePool();
    const chatId = String(request.query?.chatId || '');
    const result = await db.query(
      `SELECT v.id,v.offender_jid AS offender,v.violation_type AS type,
              v.action_taken AS action,v.status,v.details,v.created_at AS "createdAt",
              c.name AS "groupName"
       FROM moderation_violations v JOIN chats c ON c.id=v.chat_id
       WHERE ($1='' OR v.chat_id=$1) ORDER BY v.created_at DESC LIMIT 200`,
      [chatId]
    );
    return { items: result.rows };
  });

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
