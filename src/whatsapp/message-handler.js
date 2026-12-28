import { getDatabasePool } from '../config/database.js';
import { generateAIReply } from '../ai/client.js';

const db = () => getDatabasePool();
const dmRedirect = process.env.BOT_DM_REDIRECT_NUMBER || '+2347075673726';
const aiPrefix = process.env.BOT_GROUP_AI_PREFIX || '!ai';

function unwrapMessage(message = {}) {
  let current = message;
  for (const key of ['ephemeralMessage','viewOnceMessage','viewOnceMessageV2','documentWithCaptionMessage']) {
    if (current?.[key]?.message) current = current[key].message;
  }
  return current;
}
export function extractText(message) {
  const m = unwrapMessage(message);
  return m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption ||
    m.videoMessage?.caption || m.documentMessage?.caption ||
    m.buttonsResponseMessage?.selectedDisplayText || m.listResponseMessage?.title || '';
}
async function saveIncoming(accountId, msg, text) {
  const jid = msg.key.remoteJid;
  const isGroup = jid?.endsWith('@g.us');
  const sender = msg.key.participant || (msg.key.fromMe ? null : jid);
  const pushName = msg.pushName || null;
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const chat = await client.query(
      `INSERT INTO chats (whatsapp_chat_jid, chat_type, name, account_id, updated_at)
       VALUES ($1,$2,$3,$4,now())
       ON CONFLICT (whatsapp_chat_jid) DO UPDATE SET
         account_id=EXCLUDED.account_id, name=COALESCE(EXCLUDED.name,chats.name), updated_at=now()
       RETURNING id`,
      [jid, isGroup ? 'group' : 'private', isGroup ? null : pushName, accountId]
    );
    if (sender && !msg.key.fromMe) {
      await client.query(
        `INSERT INTO contacts (whatsapp_jid, display_name, push_name, last_synced_at, updated_at)
         VALUES ($1,$2,$2,now(),now())
         ON CONFLICT (whatsapp_jid) DO UPDATE SET
           push_name=COALESCE(EXCLUDED.push_name,contacts.push_name),
           display_name=COALESCE(EXCLUDED.display_name,contacts.display_name),
           last_synced_at=now(), updated_at=now()`,
        [sender, pushName]
      );
    }
    await client.query(
      `INSERT INTO messages
       (whatsapp_message_id, chat_id, sender_jid, message_type, body, from_me, sent_at, raw_metadata)
       VALUES ($1,$2,$3,$4,$5,$6,to_timestamp($7),$8::jsonb)
       ON CONFLICT (chat_id, whatsapp_message_id) DO NOTHING`,
      [msg.key.id || null, chat.rows[0].id, sender,
       Object.keys(unwrapMessage(msg.message)).find(k => k.endsWith('Message')) || 'text',
       text || null, Boolean(msg.key.fromMe), Number(msg.messageTimestamp || Date.now()/1000),
       JSON.stringify({ isGroup, pushName, participant: msg.key.participant || null })]
    );
    await client.query('COMMIT');
    return { chatId: chat.rows[0].id, isGroup, sender, jid };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function syncGroupMetadata(sock, groupJid) {
  const metadata = await sock.groupMetadata(groupJid);
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const chat = await client.query(
      `INSERT INTO chats (whatsapp_chat_jid,chat_type,name,description,updated_at)
       VALUES ($1,'group',$2,$3,now())
       ON CONFLICT (whatsapp_chat_jid) DO UPDATE SET
        name=EXCLUDED.name, description=EXCLUDED.description, updated_at=now()
       RETURNING id`,
      [groupJid, metadata.subject || null, metadata.desc || null]
    );
    const chatId = chat.rows[0].id;
    await client.query(
      'INSERT INTO group_settings (chat_id) VALUES ($1) ON CONFLICT (chat_id) DO NOTHING',
      [chatId]
    );
    for (const participant of metadata.participants || []) {
      const role = participant.admin === 'superadmin' ? 'superadmin' :
        participant.admin === 'admin' ? 'admin' : 'member';
      await client.query(
        `INSERT INTO group_participants (chat_id,participant_jid,role,is_bot,updated_at)
         VALUES ($1,$2,$3,false,now())
         ON CONFLICT (chat_id,participant_jid) DO UPDATE SET
          role=EXCLUDED.role, removed_at=NULL, updated_at=now()`,
        [chatId, participant.id, role]
      );
    }
    await client.query('COMMIT');
    return { ...metadata, chatId };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function isGroupAdmin(sock, groupJid, senderJid) {
  if (!senderJid) return false;
  try {
    const metadata = await sock.groupMetadata(groupJid);
    const participant = metadata.participants.find(p => p.id === senderJid || p.lid === senderJid);
    return Boolean(participant?.admin || participant?.superadmin);
  } catch { return false; }
}
async function loadAIHistory(chatId) {
  const result = await db().query(
    `SELECT m.role,m.content FROM ai_messages m
     JOIN ai_conversations c ON c.id=m.conversation_id
     WHERE c.chat_id=$1 ORDER BY m.created_at DESC LIMIT 12`,
    [chatId]
  );
  return result.rows.reverse().map(row => ({ role: row.role, content: row.content }));
}
async function persistAI(chatId, userText, reply) {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    let conversation = await client.query(
      'SELECT id FROM ai_conversations WHERE chat_id=$1 ORDER BY updated_at DESC LIMIT 1',
      [chatId]
    );
    if (!conversation.rowCount) {
      conversation = await client.query(
        'INSERT INTO ai_conversations (chat_id, context) VALUES ($1,$2::jsonb) RETURNING id',
        [chatId, JSON.stringify({ source: 'whatsapp' })]
      );
    }
    const id = conversation.rows[0].id;
    await client.query(
      "INSERT INTO ai_messages (conversation_id,role,content,metadata) VALUES ($1,'user',$2,'{}'::jsonb),($1,'assistant',$3,'{}'::jsonb)",
      [id, userText, reply]
    );
    await client.query('UPDATE ai_conversations SET updated_at=now() WHERE id=$1', [id]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export async function handleIncomingMessage(sock, accountId, msg) {
  if (!msg.message || msg.key.fromMe || msg.key.remoteJid === 'status@broadcast') return;
  const jid = msg.key.remoteJid;
  if (!jid || jid.endsWith('@newsletter')) return;
  const text = extractText(msg.message);
  const stored = await saveIncoming(accountId, msg, text);

  if (!stored.isGroup) {
    await sock.sendMessage(jid, {
      text: `Thanks for contacting GMST AI. For direct assistance, please message the GMST support number: ${dmRedirect}`
    });
    return;
  }

  if (!text.trim().toLowerCase().startsWith(aiPrefix.toLowerCase())) return;
  const prompt = text.trim().slice(aiPrefix.length).trim();
  if (!prompt) {
    await sock.sendMessage(jid, { text: `Please add your question after ${aiPrefix}.` }, { quoted: msg });
    return;
  }
  if (prompt.startsWith('/')) {
    const admin = await isGroupAdmin(sock, jid, stored.sender);
    await sock.sendMessage(jid, {
      text: admin
        ? 'Admin command received. The group administration command handlers are being added next.'
        : 'Only current WhatsApp group admins can use admin commands.'
    }, { quoted: msg });
    return;
  }
  try {
    const history = await loadAIHistory(stored.chatId);
    const reply = await generateAIReply(prompt, history);
    await persistAI(stored.chatId, prompt, reply);
    await sock.sendMessage(jid, { text: reply }, { quoted: msg });
  } catch (error) {
    console.error('AI reply failed:', error.message);
    await sock.sendMessage(jid, { text: 'GMST AI is temporarily unavailable. Please try again shortly.' }, { quoted: msg });
  }
}
