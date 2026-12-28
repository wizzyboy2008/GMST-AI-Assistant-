import { getDatabasePool } from '../config/database.js';

const db = () => getDatabasePool();

export const groupAdminTools = [
  { type: 'function', function: { name: 'set_group_welcome', description: 'Enable or disable automatic welcome messages for new group members, or update the welcome message template.', parameters: { type: 'object', properties: { enabled: { type: 'boolean', description: 'Whether welcome messages are enabled.' }, message: { type: 'string', description: 'Optional welcome message template. Supports {mentions}, {mention}, {group}, {count}.' } }, additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_goodbye', description: 'Enable or disable goodbye messages for members who leave or are removed, or update the goodbye template.', parameters: { type: 'object', properties: { enabled: { type: 'boolean' }, message: { type: 'string', description: 'Optional goodbye template. Supports {mentions}, {mention}, {group}, {count}.' } }, additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_anti_link', description: 'Enable or disable group anti-link moderation.', parameters: { type: 'object', properties: { enabled: { type: 'boolean' } }, required: ['enabled'], additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_rules', description: 'Set the group rules text that is appended to new-member welcome messages.', parameters: { type: 'object', properties: { rules: { type: 'string' } }, required: ['rules'], additionalProperties: false } } },
  { type: 'function', function: { name: 'allow_group_link_domain', description: 'Add a trusted domain to the group anti-link allowlist.', parameters: { type: 'object', properties: { domain: { type: 'string' } }, required: ['domain'], additionalProperties: false } } },
  { type: 'function', function: { name: 'remove_group_link_domain', description: 'Remove a trusted domain from the group anti-link allowlist.', parameters: { type: 'object', properties: { domain: { type: 'string' } }, required: ['domain'], additionalProperties: false } } },
  { type: 'function', function: { name: 'get_group_settings', description: 'Read the current welcome, goodbye, anti-link, allowed-domain and rules settings for this group.', parameters: { type: 'object', properties: {}, additionalProperties: false } } }
];

function normaliseDomain(value) {
  let raw = String(value || '').trim().toLowerCase();
  if (raw.startsWith('https://')) raw = raw.slice(8);
  else if (raw.startsWith('http://')) raw = raw.slice(7);
  if (raw.startsWith('www.')) raw = raw.slice(4);
  raw = raw.split('/')[0].split(':')[0].split('?')[0].split('#')[0];
  if (!raw || raw.length > 253) return null;
  const labels = raw.split('.');
  if (labels.length < 2 || labels.some(label =>
    !label || label.length > 63 || label.startsWith('-') || label.endsWith('-') ||
    [...label].some(ch => !((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '-'))
  )) return null;
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || [...tld].some(ch => ch < 'a' || ch > 'z')) return null;
  return raw;
}

async function isCurrentGroupAdmin(sock, groupJid, senderJid) {
  if (!senderJid) return false;
  const metadata = await sock.groupMetadata(groupJid);
  const participant = (metadata.participants || []).find(p =>
    [p.id, p.lid, p.phoneNumber].filter(Boolean).includes(senderJid)
  );
  return Boolean(participant?.admin || participant?.superadmin);
}

async function audit(stored, action, details = {}, outcome = 'success') {
  await db().query(
    `INSERT INTO audit_logs (actor_type,actor_id,action,resource_type,resource_id,outcome,details)
     VALUES ('whatsapp_group_admin',$1,$2,'group',$3,$4,$5::jsonb)`,
    [stored.sender, action, stored.chatId, outcome, JSON.stringify(details)]
  );
}

export async function executeGroupAdminTool(sock, stored, toolName, args = {}) {
  const allowedNames = new Set(groupAdminTools.map(t => t.function.name));
  if (!allowedNames.has(toolName)) throw new Error('Unknown group administration tool.');
  const admin = await isCurrentGroupAdmin(sock, stored.jid, stored.sender).catch(() => false);
  if (!admin) {
    await audit(stored, 'group_tool_denied', { tool: toolName }, 'denied').catch(() => {});
    throw new Error('Only current WhatsApp group admins can change or view group settings.');
  }

  await db().query(
    'INSERT INTO group_settings (chat_id) VALUES ($1) ON CONFLICT (chat_id) DO NOTHING',
    [stored.chatId]
  );

  if (toolName === 'get_group_settings') {
    const result = await db().query(
      'SELECT welcome_enabled,anti_link_enabled,allowed_domains,welcome_message,rules_message,settings FROM group_settings WHERE chat_id=$1',
      [stored.chatId]
    );
    const s = result.rows[0] || {};
    const extra = s.settings || {};
    return [
      'Group settings:',
      'Welcome: ' + (s.welcome_enabled ? 'ON' : 'OFF'),
      'Goodbye: ' + (extra.goodbye_enabled === false ? 'OFF' : 'ON'),
      'Anti-link: ' + (s.anti_link_enabled ? 'ON' : 'OFF'),
      'Allowed domains: ' + ((s.allowed_domains || []).join(', ') || 'none'),
      'Rules: ' + (s.rules_message ? s.rules_message : 'not configured')
    ].join('\\n');
  }

  if (toolName === 'set_group_welcome') {
    if (typeof args.enabled === 'boolean') await db().query('UPDATE group_settings SET welcome_enabled=$2,updated_at=now() WHERE chat_id=$1',[stored.chatId,args.enabled]);
    if (typeof args.message === 'string') {
      const message=args.message.trim();
      if (!message || message.length>1000) throw new Error('Welcome template must be between 1 and 1,000 characters.');
      await db().query('UPDATE group_settings SET welcome_message=$2,updated_at=now() WHERE chat_id=$1',[stored.chatId,message]);
    }
    await audit(stored,'group_welcome_updated',{enabled:args.enabled,messageUpdated:typeof args.message==='string'});
    return 'Welcome settings updated successfully.';
  }

  if (toolName === 'set_group_goodbye') {
    if (typeof args.enabled === 'boolean') await db().query("UPDATE group_settings SET settings=jsonb_set(settings,'{goodbye_enabled}',$2::jsonb,true),updated_at=now() WHERE chat_id=$1",[stored.chatId,JSON.stringify(args.enabled)]);
    if (typeof args.message === 'string') {
      const message=args.message.trim();
      if (!message || message.length>1000) throw new Error('Goodbye template must be between 1 and 1,000 characters.');
      await db().query("UPDATE group_settings SET settings=jsonb_set(settings,'{goodbye_message}',$2::jsonb,true),updated_at=now() WHERE chat_id=$1",[stored.chatId,JSON.stringify(message)]);
    }
    await audit(stored,'group_goodbye_updated',{enabled:args.enabled,messageUpdated:typeof args.message==='string'});
    return 'Goodbye settings updated successfully.';
  }

  if (toolName === 'set_group_anti_link') {
    if (typeof args.enabled !== 'boolean') throw new Error('The anti-link enabled value must be true or false.');
    await db().query('UPDATE group_settings SET anti_link_enabled=$2,updated_at=now() WHERE chat_id=$1',[stored.chatId,args.enabled]);
    await audit(stored,'group_antilink_updated',{enabled:args.enabled});
    return 'Anti-link moderation ' + (args.enabled ? 'enabled' : 'disabled') + ' for this group.';
  }

  if (toolName === 'set_group_rules') {
    const rules=String(args.rules||'').trim();
    if (!rules || rules.length>3000) throw new Error('Group rules must be between 1 and 3,000 characters.');
    await db().query('UPDATE group_settings SET rules_message=$2,updated_at=now() WHERE chat_id=$1',[stored.chatId,rules]);
    await audit(stored,'group_rules_updated',{length:rules.length});
    return 'Group rules saved successfully.';
  }

  const domain=normaliseDomain(args.domain);
  if (!domain) throw new Error('Please provide a valid domain, such as example.com.');
  if (toolName === 'allow_group_link_domain') {
    await db().query('UPDATE group_settings SET allowed_domains=CASE WHEN $2=ANY(allowed_domains) THEN allowed_domains ELSE array_append(allowed_domains,$2) END,updated_at=now() WHERE chat_id=$1',[stored.chatId,domain]);
    await audit(stored,'group_domain_allowed',{domain});
    return domain+' added to this group’s allowed-link list.';
  }
  await db().query('UPDATE group_settings SET allowed_domains=array_remove(allowed_domains,$2),updated_at=now() WHERE chat_id=$1',[stored.chatId,domain]);
  await audit(stored,'group_domain_removed',{domain});
  return domain+' removed from this group’s allowed-link list.';
}
