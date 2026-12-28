import { getDatabasePool } from '../config/database.js';

const db = () => getDatabasePool();

function normaliseDomain(value) {
  const raw = String(value || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[\s/:?#]/)[0];
  if (!raw || raw.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(raw)) return null;
  return raw;
}

async function currentGroupAdmin(sock, groupJid, senderJid) {
  if (!senderJid) return false;
  const metadata = await sock.groupMetadata(groupJid);
  const participant = (metadata.participants || []).find(p =>
    [p.id, p.lid, p.phoneNumber].filter(Boolean).includes(senderJid)
  );
  return Boolean(participant?.admin || participant?.superadmin);
}

async function audit(stored, action, details = {}) {
  await db().query(
    `INSERT INTO audit_logs (actor_type,actor_id,action,resource_type,resource_id,outcome,details)
     VALUES ('whatsapp_group_admin',$1,$2,'group',$3,'success',$4::jsonb)`,
    [stored.sender, action, stored.chatId, JSON.stringify(details)]
  );
}

export async function handleGroupAdminCommand(sock, stored, msg, rawPrompt, sendReply) {
  const input = String(rawPrompt || '').trim().replace(/^\//, '');
  const [head, ...tail] = input.split(/\s+/);
  const command = String(head || '').toLowerCase();
  const rest = tail.join(' ').trim();

  if (command === 'help') {
    await sendReply([
      '*GMST group commands*',
      '/welcome on|off',
      '/welcome message <text>',
      '/goodbye on|off',
      '/goodbye message <text>',
      '/antilink on|off',
      '/rules <text>',
      '/allowdomain <domain>',
      '/disallowdomain <domain>',
      '/settings'
    ].join('\n'));
    return true;
  }

  const admin = await currentGroupAdmin(sock, stored.jid, stored.sender).catch(() => false);
  if (!admin) {
    await sendReply('Only current WhatsApp group admins can change group settings.');
    await audit(stored, 'group_command_denied', { command }).catch(() => {});
    return true;
  }

  await db().query(
    'INSERT INTO group_settings (chat_id) VALUES ($1) ON CONFLICT (chat_id) DO NOTHING',
    [stored.chatId]
  );

  if (command === 'settings') {
    const result = await db().query(
      'SELECT welcome_enabled,anti_link_enabled,allowed_domains,welcome_message,rules_message,settings FROM group_settings WHERE chat_id=$1',
      [stored.chatId]
    );
    const s = result.rows[0];
    const extra = s.settings || {};
    await sendReply([
      '*Group settings*',
      'Welcome: ' + (s.welcome_enabled ? 'ON' : 'OFF'),
      'Goodbye: ' + (extra.goodbye_enabled === false ? 'OFF' : 'ON'),
      'Anti-link: ' + (s.anti_link_enabled ? 'ON' : 'OFF'),
      'Allowed domains: ' + ((s.allowed_domains || []).join(', ') || 'none'),
      'Rules: ' + (s.rules_message ? 'configured' : 'not set')
    ].join('\n'));
    return true;
  }

  const state = rest.toLowerCase();
  if (command === 'welcome' && ['on','off'].includes(state)) {
    await db().query('UPDATE group_settings SET welcome_enabled=$2,updated_at=now() WHERE chat_id=$1',[stored.chatId,state==='on']);
    await audit(stored,'group_welcome_toggled',{enabled:state==='on'});
    await sendReply('Welcome messages are now ' + state.toUpperCase() + ' for this group.');
    return true;
  }
  if (command === 'goodbye' && ['on','off'].includes(state)) {
    await db().query(
      "UPDATE group_settings SET settings=jsonb_set(settings,'{goodbye_enabled}',$2::jsonb,true),updated_at=now() WHERE chat_id=$1",
      [stored.chatId,JSON.stringify(state==='on')]
    );
    await audit(stored,'group_goodbye_toggled',{enabled:state==='on'});
    await sendReply('Goodbye messages are now ' + state.toUpperCase() + ' for this group.');
    return true;
  }
  if (command === 'antilink' && ['on','off'].includes(state)) {
    await db().query('UPDATE group_settings SET anti_link_enabled=$2,updated_at=now() WHERE chat_id=$1',[stored.chatId,state==='on']);
    await audit(stored,'group_antilink_toggled',{enabled:state==='on'});
    await sendReply('Anti-link moderation is now ' + state.toUpperCase() + ' for this group.');
    return true;
  }
  if (command === 'welcome' && rest.toLowerCase().startsWith('message ')) {
    const message = rest.slice(8).trim();
    if (!message || message.length > 1000) { await sendReply('Provide a welcome template (maximum 1,000 characters).'); return true; }
    await db().query('UPDATE group_settings SET welcome_message=$2,updated_at=now() WHERE chat_id=$1',[stored.chatId,message]);
    await audit(stored,'group_welcome_template_updated',{length:message.length});
    await sendReply('Welcome template saved. Supported placeholders: {mentions}, {mention}, {group}, {count}.');
    return true;
  }
  if (command === 'goodbye' && rest.toLowerCase().startsWith('message ')) {
    const message = rest.slice(8).trim();
    if (!message || message.length > 1000) { await sendReply('Provide a goodbye template (maximum 1,000 characters).'); return true; }
    await db().query(
      "UPDATE group_settings SET settings=jsonb_set(settings,'{goodbye_message}',$2::jsonb,true),updated_at=now() WHERE chat_id=$1",
      [stored.chatId,JSON.stringify(message)]
    );
    await audit(stored,'group_goodbye_template_updated',{length:message.length});
    await sendReply('Goodbye template saved. Supported placeholders: {mentions}, {mention}, {group}, {count}.');
    return true;
  }
  if (command === 'rules') {
    if (!rest || rest.length > 3000) { await sendReply('Usage: /rules <group rules text> (maximum 3,000 characters).'); return true; }
    await db().query('UPDATE group_settings SET rules_message=$2,updated_at=now() WHERE chat_id=$1',[stored.chatId,rest]);
    await audit(stored,'group_rules_updated',{length:rest.length});
    await sendReply('Group rules saved. They will be included in new-member welcome messages.');
    return true;
  }
  if (command === 'allowdomain' || command === 'disallowdomain') {
    const domain = normaliseDomain(rest);
    if (!domain) { await sendReply('Provide a valid domain, for example /allowdomain example.com.'); return true; }
    if (command === 'allowdomain') {
      await db().query(
        'UPDATE group_settings SET allowed_domains=CASE WHEN $2=ANY(allowed_domains) THEN allowed_domains ELSE array_append(allowed_domains,$2) END,updated_at=now() WHERE chat_id=$1',
        [stored.chatId,domain]
      );
    } else {
      await db().query(
        'UPDATE group_settings SET allowed_domains=array_remove(allowed_domains,$2),updated_at=now() WHERE chat_id=$1',
        [stored.chatId,domain]
      );
    }
    await audit(stored,command==='allowdomain'?'group_domain_allowed':'group_domain_removed',{domain});
    await sendReply(command==='allowdomain' ? domain+' has been added to this group’s allowed-link list.' : domain+' has been removed from this group’s allowed-link list.');
    return true;
  }

  await sendReply('Unknown group command. Send /help to see the available commands.');
  return true;
}
