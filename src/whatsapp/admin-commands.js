import { getDatabasePool } from '../config/database.js';

const db = () => getDatabasePool();

export const groupAdminTools = [
  { type: 'function', function: { name: 'set_group_welcome', description: 'Enable or disable automatic welcome messages for new group members, or update the welcome message template.', parameters: { type: 'object', properties: { enabled: { type: 'boolean', description: 'Whether welcome messages are enabled.' }, message: { type: 'string', description: 'Optional welcome message template. Supports {mentions}, {mention}, {group}, {count}.' } }, additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_goodbye', description: 'Enable or disable goodbye messages for members who leave or are removed, or update the goodbye template.', parameters: { type: 'object', properties: { enabled: { type: 'boolean' }, message: { type: 'string', description: 'Optional goodbye template. Supports {mentions}, {mention}, {group}, {count}.' } }, additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_anti_link', description: 'Enable or disable group anti-link moderation.', parameters: { type: 'object', properties: { enabled: { type: 'boolean' } }, required: ['enabled'], additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_rules', description: 'Set the group rules text that is appended to new-member welcome messages.', parameters: { type: 'object', properties: { rules: { type: 'string' } }, required: ['rules'], additionalProperties: false } } },
  { type: 'function', function: { name: 'allow_group_link_domain', description: 'Add a trusted domain to the group anti-link allowlist.', parameters: { type: 'object', properties: { domain: { type: 'string' } }, required: ['domain'], additionalProperties: false } } },
  { type: 'function', function: { name: 'remove_group_link_domain', description: 'Remove a trusted domain from the group anti-link allowlist.', parameters: { type: 'object', properties: { domain: { type: 'string' } }, required: ['domain'], additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_anti_spam', description: 'Enable or disable automatic spam and repeated-message moderation in this group.', parameters: { type: 'object', properties: { enabled: { type: 'boolean' } }, required: ['enabled'], additionalProperties: false } } },
  { type: 'function', function: { name: 'trust_group_member', description: 'Add a current group participant to the trusted-member list so automatic spam and link moderation will not act on them.', parameters: { type: 'object', properties: { member_jid: { type: 'string', description: 'The exact WhatsApp participant JID of the member to trust.' } }, required: ['member_jid'], additionalProperties: false } } },
  { type: 'function', function: { name: 'untrust_group_member', description: 'Remove a participant from this group trusted-member list.', parameters: { type: 'object', properties: { member_jid: { type: 'string' } }, required: ['member_jid'], additionalProperties: false } } },
  { type: 'function', function: { name: 'list_trusted_group_members', description: 'List the trusted members configured for this group.', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_message_mode', description: 'Lock the group so only admins can send messages, or unlock it so all participants can send messages. Use only when the admin explicitly asks to lock or unlock group messaging.', parameters: { type: 'object', properties: { mode: { type: 'string', enum: ['admins_only', 'everyone'] } }, required: ['mode'], additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_info_mode', description: 'Restrict group subject, description and settings edits to admins, or allow all participants to edit group info.', parameters: { type: 'object', properties: { mode: { type: 'string', enum: ['admins_only', 'everyone'] } }, required: ['mode'], additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_subject', description: 'Change this WhatsApp group name/subject.', parameters: { type: 'object', properties: { subject: { type: 'string' } }, required: ['subject'], additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_description', description: 'Change this WhatsApp group description.', parameters: { type: 'object', properties: { description: { type: 'string' } }, required: ['description'], additionalProperties: false } } },
  { type: 'function', function: { name: 'get_group_info', description: 'Get actual WhatsApp group information, NOT GMST bot configuration settings. Use for requests like group info, group details, who is admin, how many members, group name/description, and to verify whether group messaging or group-info editing is currently locked. This reads fresh WhatsApp group metadata and does not change anything.', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
  { type: 'function', function: { name: 'set_group_member_admin', description: 'Promote or demote a specific current WhatsApp group participant as an admin. Only use when the group admin explicitly requests promotion or demotion. The member_jid must be supplied from an explicit WhatsApp @mention context, never guessed from a display name.', parameters: { type: 'object', properties: { member_jid: { type: 'string', description: 'Exact participant JID resolved from the message @mention context.' }, action: { type: 'string', enum: ['promote', 'demote'] } }, required: ['member_jid','action'], additionalProperties: false } } },
  { type: 'function', function: { name: 'get_group_settings', description: 'Read the current welcome, goodbye, anti-spam, trusted-member, anti-link, allowed-domain and rules settings for this group.', parameters: { type: 'object', properties: {}, additionalProperties: false } } }
  ,{ type: 'function', function: { name: 'add_whatsapp_group_participants', description: 'Add explicitly tagged members of the current source group to the most recently created WhatsApp group associated with this source group. Use for follow-up requests to add another person to the group already created. NEVER create a new group for this operation. Do not use unless the user asks to add/invite participants to an existing previously created group.', parameters: { type: 'object', properties: { participant_jids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 20, description: 'Exact participant JIDs resolved from explicit WhatsApp @mentions in the current message.' } }, required: ['participant_jids'], additionalProperties: false } } }
  ,{ type: 'function', function: { name: 'create_whatsapp_group', description: 'Create a new WhatsApp group. Only use when the current group admin explicitly asks to create a new group. Require a group subject and explicit WhatsApp @mentions of at least one existing participant from this current group to add. Never guess recipients or reuse ordinary names without verified mention JIDs.', parameters: { type: 'object', properties: { subject: { type: 'string', description: 'Name/subject for the new WhatsApp group.' }, participant_jids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 20, description: 'Exact participant JIDs resolved from explicit WhatsApp @mentions in the current message.' } }, required: ['subject','participant_jids'], additionalProperties: false } } }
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

function jidAliases(value) {
  if (!value) return [];
  const raw = String(value).trim().toLowerCase();
  const aliases = new Set([raw]);
  if (raw.includes('@')) {
    const [local, server] = raw.split('@');
    const cleanLocal = local.split(':')[0];
    aliases.add(`${cleanLocal}@${server}`);
    if (server === 's.whatsapp.net') aliases.add(cleanLocal.replace(/[^0-9]/g, ''));
  } else if (/^[+0-9]+$/.test(raw)) {
    aliases.add(raw.replace(/[^0-9]/g, ''));
  }
  aliases.delete('');
  return [...aliases];
}

function idsMatchForGroupInfo(participant, jid) {
  if (!jid) return false;
  return sameWhatsAppUser([jid], [participant?.id, participant?.lid, participant?.phoneNumber]);
}

function sameWhatsAppUser(leftValues, rightValues) {
  const left = new Set(leftValues.flatMap(jidAliases));
  return rightValues.flatMap(jidAliases).some(value => left.has(value));
}

async function resolveParticipantDisplayName(participant) {
  const ids = [participant?.id, participant?.lid, participant?.phoneNumber].filter(Boolean);
  const digits = ids.map(value => String(value).split('@')[0].split(':')[0].replace(/[^0-9]/g, '')).filter(Boolean);
  const saved = await db().query(
    'SELECT display_name,push_name,phone_number FROM contacts ' +
    'WHERE whatsapp_jid = ANY($1::text[]) OR whatsapp_lid = ANY($1::text[]) OR phone_number = ANY($2::text[]) ' +
    'ORDER BY CASE WHEN display_name IS NOT NULL AND display_name <> \'\' THEN 0 WHEN push_name IS NOT NULL AND push_name <> \'\' THEN 1 ELSE 2 END LIMIT 1',
    [ids, digits]
  ).catch(() => ({ rows: [] }));
  const row = saved.rows[0] || {};
  const name = [row.display_name, row.push_name, participant?.notify, participant?.name, participant?.verifiedName]
    .map(value => String(value || '').trim())
    .find(value => value && !value.includes('@') && ![...value].every(ch => '0123456789+ ()-'.includes(ch)));
  if (name) return name;

  // Fall back to a real phone number, never a raw WhatsApp JID or LID.
  for (const candidate of [row.phone_number, participant?.phoneNumber, participant?.id]) {
    if (!candidate) continue;
    const raw = String(candidate).trim();
    const server = raw.includes('@') ? raw.split('@')[1].toLowerCase() : '';
    if (server && server !== 's.whatsapp.net') continue;
    const local = raw.split('@')[0].split(':')[0];
    const number = local.replace(/[^0-9]/g, '');
    if (number.length >= 7) return '+' + number;
  }
  return 'Phone number unavailable';
}

async function isCurrentGroupAdmin(sock, groupJid, senderJid) {
  if (!senderJid) return false;
  const metadata = await sock.groupMetadata(groupJid);
  const participant = (metadata.participants || []).find(p =>
    sameWhatsAppUser([senderJid], [p.id, p.lid, p.phoneNumber])
  );
  return Boolean(participant?.admin || participant?.superadmin);
}

async function requireBotAdmin(sock, groupJid) {
  const metadata = await sock.groupMetadata(groupJid);
  const bot = (metadata.participants || []).find(p =>
    sameWhatsAppUser([sock.user?.id, sock.user?.lid], [p.id, p.lid, p.phoneNumber])
  );
  if (!bot?.admin && !bot?.superadmin) {
    throw new Error('GMST AI is not listed as a group admin by WhatsApp. Please promote the bot account itself, then retry.');
  }
  return metadata;
}

async function audit(stored, action, details = {}, outcome = 'success') {
  await db().query(
    `INSERT INTO audit_logs (actor_type,actor_id,action,resource_type,resource_id,outcome,details)
     VALUES ('admin',$1,$2,'group',$3,$4,$5::jsonb)`,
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

  if (toolName === 'set_group_message_mode') {
    if (!['admins_only', 'everyone'].includes(args.mode)) throw new Error('Choose admins_only or everyone.');
    await requireBotAdmin(sock, stored.jid);
    const expectedAnnounce = args.mode === 'admins_only';
    await sock.groupSettingUpdate(stored.jid, expectedAnnounce ? 'announcement' : 'not_announcement');
    const verified = await sock.groupMetadata(stored.jid);
    if (typeof verified.announce === 'boolean' && verified.announce !== expectedAnnounce) {
      throw new Error('WhatsApp did not confirm the requested messaging setting. Current state: ' + (verified.announce ? 'admins only' : 'everyone') + '.');
    }
    await audit(stored, 'group_message_mode_updated', { mode: args.mode, verified: typeof verified.announce === 'boolean' });
    return verified.announce === true
      ? 'Confirmed by WhatsApp: the group is locked; only admins can send messages.'
      : verified.announce === false
        ? 'Confirmed by WhatsApp: the group is open; all participants can send messages.'
        : 'WhatsApp accepted the group messaging update, but its current state could not be independently verified.';
  }

  if (toolName === 'set_group_info_mode') {
    if (!['admins_only', 'everyone'].includes(args.mode)) throw new Error('Choose admins_only or everyone.');
    await requireBotAdmin(sock, stored.jid);
    const expectedRestrict = args.mode === 'admins_only';
    await sock.groupSettingUpdate(stored.jid, expectedRestrict ? 'locked' : 'unlocked');
    const verified = await sock.groupMetadata(stored.jid);
    if (typeof verified.restrict === 'boolean' && verified.restrict !== expectedRestrict) {
      throw new Error('WhatsApp did not confirm the requested group-info setting. Current state: ' + (verified.restrict ? 'admins only' : 'everyone') + '.');
    }
    await audit(stored, 'group_info_mode_updated', { mode: args.mode, verified: typeof verified.restrict === 'boolean' });
    return verified.restrict === true
      ? 'Confirmed by WhatsApp: only admins can edit group information.'
      : verified.restrict === false
        ? 'Confirmed by WhatsApp: all participants can edit group information.'
        : 'WhatsApp accepted the update, but the current group-info permission could not be independently verified.';
  }

  if (toolName === 'create_whatsapp_group') {
    const subject = String(args.subject || '').trim();
    if (!subject || subject.length > 100) throw new Error('New group name must be between 1 and 100 characters.');
    if (!Array.isArray(args.participant_jids) || args.participant_jids.length < 1 || args.participant_jids.length > 20) {
      throw new Error('Tag at least one and no more than 20 existing group members to add to the new group.');
    }
    const currentGroup = await sock.groupMetadata(stored.jid);
    const requested = [...new Set(args.participant_jids.map(value => String(value || '').trim()).filter(Boolean))];
    if (requested.length !== args.participant_jids.length) throw new Error('One or more tagged participants were invalid or duplicated.');
    const participants = requested.map(jid => {
      const raw = String(jid).trim();
      const bareDigits = /^\\d{7,20}$/.test(raw) ? raw : null;
      // Some model/tool-call paths strip the @lid/@s.whatsapp.net suffix.
      // Resolve a bare numeric identifier only by exact local-part equality
      // against WhatsApp's live participant metadata; never infer or fabricate a JID.
      const matches = (currentGroup.participants || []).filter(p => {
        if (sameWhatsAppUser([raw], [p.id, p.lid, p.phoneNumber])) return true;
        if (!bareDigits) return false;
        return [p.id, p.lid, p.phoneNumber].some(value => {
          if (!value) return false;
          const local = String(value).split('@')[0].split(':')[0];
          return /^\\d{7,20}$/.test(local) && local === bareDigits;
        });
      });
      if (!matches.length) throw new Error('Every person added must be an explicitly tagged member of this current group. I could not match the supplied identifier to a live group participant.');
      if (matches.length > 1) throw new Error('The supplied numeric participant identifier matches more than one group record. Please tag that member again so WhatsApp supplies an unambiguous mention.');
      const match = matches[0];
      // Baileys may expose the same person as an @lid and a phone JID.
      // Prefer the verified phone JID for groupCreate; never derive a phone from an LID.
      const candidates = [match.phoneNumber, match.id, match.lid].filter(Boolean).map(value => String(value).trim());
      const canonical = candidates.find(value => value.endsWith('@s.whatsapp.net'))
        || candidates.find(value => value.endsWith('@lid'))
        || candidates.find(value => value.includes('@'));
      if (!canonical) throw new Error('WhatsApp did not provide a usable participant ID for one of the tagged members.');
      return canonical;
    });
    const uniqueParticipants = [...new Set(participants)];
    if (!uniqueParticipants.length) throw new Error('Tag at least one current group member to add.');
    let created;
    try {
      created = await sock.groupCreate(subject, uniqueParticipants);
    } catch (error) {
      const detail = {
        operation: 'groupCreate',
        errorName: error?.name || 'Error',
        errorMessage: String(error?.message || 'Unknown WhatsApp error').slice(0, 300),
        errorCode: error?.code || error?.output?.statusCode || null,
        participantCount: uniqueParticipants.length,
        participantAddressing: uniqueParticipants.map(jid => jid.endsWith('@s.whatsapp.net') ? 'phone_jid' : jid.endsWith('@lid') ? 'lid' : 'other')
      };
      console.error('WhatsApp group creation failed:', JSON.stringify(detail));
      throw new Error('WhatsApp could not create the group (' + detail.errorName + ': ' + detail.errorMessage + '). The request used ' + detail.participantAddressing.join(', ') + ' participant identifiers. Please check the WhatsApp connection and try again; if it repeats, share the approximate time so the server log can be matched.');
    }
    const newGroupJid = created?.id || created?.gid || created?.jid;
    if (!newGroupJid || !String(newGroupJid).endsWith('@g.us')) {
      throw new Error('WhatsApp did not return a valid new group ID. Check the Future account’s WhatsApp chats before retrying to avoid creating a duplicate.');
    }
    let verified = null;
    try { verified = await sock.groupMetadata(newGroupJid); } catch (error) {
      console.warn('New WhatsApp group metadata verification failed:', error.message);
    }
    await db().query(
      "UPDATE group_settings SET settings = jsonb_set(COALESCE(settings,'{}'::jsonb), '{last_created_group}', $2::jsonb, true), updated_at=now() WHERE chat_id=$1",
      [stored.chatId, JSON.stringify({ jid: newGroupJid, subject: verified?.subject || subject, createdAt: new Date().toISOString() })]
    );
    await audit(stored, 'whatsapp_group_created', {
      newGroupJid,
      subject: verified?.subject || subject,
      participantCount: uniqueParticipants.length,
      verified: Boolean(verified)
    });
    return {
      text: [
        verified ? 'WhatsApp confirmed the new group was created.' : 'WhatsApp accepted the group-creation request.',
        'Group name: ' + (verified?.subject || subject),
        'Members added: ' + uniqueParticipants.length,
        'Group ID: ' + newGroupJid,
        verified ? 'Current member count: ' + (verified.participants || []).length : ''
      ].filter(Boolean).join('\\n')
    };
  }

  if (toolName === 'add_whatsapp_group_participants') {
    if (!Array.isArray(args.participant_jids) || args.participant_jids.length < 1 || args.participant_jids.length > 20) {
      throw new Error('Tag at least one current group member to add to the existing group.');
    }
    const sourceMetadata = await sock.groupMetadata(stored.jid);
    const requested = [...new Set(args.participant_jids.map(value => String(value || '').trim()).filter(Boolean))];
    if (!requested.length || requested.length !== args.participant_jids.length) throw new Error('One or more tagged participants were invalid or duplicated.');
    const participants = requested.map(raw => {
      const bareDigits = /^\\d{7,20}$/.test(raw) ? raw : null;
      const matches = (sourceMetadata.participants || []).filter(p => {
        if (sameWhatsAppUser([raw], [p.id, p.lid, p.phoneNumber])) return true;
        if (!bareDigits) return false;
        return [p.id, p.lid, p.phoneNumber].some(value => {
          if (!value) return false;
          const local = String(value).split('@')[0].split(':')[0];
          return /^\\d{7,20}$/.test(local) && local === bareDigits;
        });
      });
      if (matches.length !== 1) throw new Error(matches.length ? 'A tagged member matched multiple WhatsApp records. Please tag them again.' : 'Every person added must be an explicitly tagged member of this current group.');
      const p = matches[0];
      const ids = [p.phoneNumber,p.id,p.lid].filter(Boolean).map(String);
      const canonical = ids.find(value => value.endsWith('@s.whatsapp.net')) || ids.find(value => value.endsWith('@lid'));
      if (!canonical) throw new Error('WhatsApp did not provide a usable identifier for one tagged member.');
      return canonical;
    });
    const settingsResult = await db().query('SELECT settings FROM group_settings WHERE chat_id=$1', [stored.chatId]);
    const target = settingsResult.rows[0]?.settings?.last_created_group;
    if (!target?.jid || !String(target.jid).endsWith('@g.us')) {
      throw new Error('I cannot find a previously created destination group for this conversation. I will not create another group automatically. Please provide the existing group link or ask an admin to select the destination.');
    }
    const targetMetadata = await sock.groupMetadata(target.jid);
    await requireBotAdmin(sock, target.jid);
    const existing = targetMetadata.participants || [];
    const toAdd = participants.filter(jid => !existing.some(p => sameWhatsAppUser([jid], [p.id,p.lid,p.phoneNumber])));
    if (!toAdd.length) return 'The tagged member(s) are already in the existing group: ' + (targetMetadata.subject || target.subject || 'the previously created group') + '. No new group was created.';
    const result = await sock.groupParticipantsUpdate(target.jid, toAdd, 'add');
    const refreshed = await sock.groupMetadata(target.jid).catch(() => null);
    const addedCount = toAdd.filter(jid => (refreshed?.participants || []).some(p => sameWhatsAppUser([jid], [p.id,p.lid,p.phoneNumber]))).length;
    await audit(stored, 'whatsapp_group_members_added', { targetGroupJid: target.jid, participantCount: toAdd.length, confirmedAddedCount: addedCount });
    return 'Existing group: ' + (refreshed?.subject || target.subject || 'previously created group') + '\\n' +
      'WhatsApp accepted the add-member request for ' + toAdd.length + ' member(s).' +
      (refreshed ? '\\nConfirmed members added: ' + addedCount : '') +
      '\\nNo new group was created.';
  }

  if (toolName === 'set_group_subject') {
    const subject = String(args.subject || '').trim();
    if (!subject || subject.length > 100) throw new Error('Group name must be between 1 and 100 characters.');
    await requireBotAdmin(sock, stored.jid);
    await sock.groupUpdateSubject(stored.jid, subject);
    await audit(stored, 'group_subject_updated', { subject });
    return 'Group name updated to: ' + subject;
  }

  if (toolName === 'set_group_description') {
    const description = String(args.description || '').trim();
    if (!description || description.length > 2048) throw new Error('Group description must be between 1 and 2,048 characters.');
    await requireBotAdmin(sock, stored.jid);
    await sock.groupUpdateDescription(stored.jid, description);
    await audit(stored, 'group_description_updated', { length: description.length });
    return 'Group description updated successfully.';
  }

  if (toolName === 'get_group_info') {
    const metadata = await sock.groupMetadata(stored.jid);
    const participants = metadata.participants || [];
    const admins = participants.filter(p => p.admin || p.superadmin);
    const subject = metadata.subject || 'Unnamed group';
    const description = metadata.desc || 'No group description set';
    const messaging = typeof metadata.announce === 'boolean'
      ? (metadata.announce ? 'Admins only (locked)' : 'All participants (open)')
      : 'Unknown';
    const editing = typeof metadata.restrict === 'boolean'
      ? (metadata.restrict ? 'Admins only' : 'All participants')
      : 'Unknown';

    const describeParticipant = async (participant) => {
      const ids = [participant?.id, participant?.lid, participant?.phoneNumber].filter(Boolean);
      const digits = ids.map(value => String(value).split('@')[0].split(':')[0].replace(/[^0-9]/g, '')).filter(Boolean);
      const label = await resolveParticipantDisplayName(participant);
      return {
        label,
        jid: participant?.id || participant?.phoneNumber || participant?.lid || null
      };
    };

    const adminDetails = await Promise.all(admins.map(describeParticipant));
    const creatorJid = metadata.owner || metadata.subjectOwner || null;
    const creatorParticipant = participants.find(p =>
      idsMatchForGroupInfo(p, creatorJid)
    );
    const creatorDetails = creatorParticipant
      ? await describeParticipant(creatorParticipant)
      : creatorJid
        ? await describeParticipant({ id: creatorJid })
        : null;
    const mentions = [...new Set([
      ...adminDetails.map(item => item.jid),
      creatorDetails?.jid
    ].filter(Boolean))];

    return {
      text: [
        'WhatsApp group information:',
        'Name: ' + subject,
        'Description: ' + description,
        'Members: ' + participants.length,
        'Created by: ' + (creatorDetails?.label || 'Creator information unavailable from WhatsApp'),
        'Group admins (' + admins.length + '): ' + (adminDetails.map(item => item.label).join(', ') || 'Not available'),
        'Who can send messages: ' + messaging,
        'Who can edit group info: ' + editing
      ].join('\n'),
      mentions
    };
  }

  if (toolName === 'set_group_member_admin') {
    const memberJid = String(args.member_jid || '').trim();
    if (!memberJid || !memberJid.includes('@')) {
      throw new Error('I could not identify the tagged member. Please mention the person directly using WhatsApp @mention.');
    }
    if (!['promote','demote'].includes(args.action)) throw new Error('Choose promote or demote.');
    const metadata = await requireBotAdmin(sock, stored.jid);
    const participant = (metadata.participants || []).find(p =>
      sameWhatsAppUser([memberJid], [p.id,p.lid,p.phoneNumber])
    );
    if (!participant) throw new Error('The mentioned account is not a current participant in this group.');
    if (sameWhatsAppUser([sock.user?.id,sock.user?.lid], [participant.id,participant.lid,participant.phoneNumber])) {
      throw new Error('I cannot change my own group-admin role.');
    }
    const alreadyAdmin = Boolean(participant.admin || participant.superadmin);
    if (args.action === 'promote' && alreadyAdmin) {
      return 'No change made: that participant is already a group admin.';
    }
    if (args.action === 'demote' && !alreadyAdmin) {
      return 'No change made: that participant is not currently a group admin.';
    }
    await sock.groupParticipantsUpdate(stored.jid, [participant.id], args.action);
    const refreshed = await sock.groupMetadata(stored.jid);
    const updated = (refreshed.participants || []).find(p =>
      sameWhatsAppUser([memberJid], [p.id,p.lid,p.phoneNumber])
    );
    const confirmed = Boolean(updated?.admin || updated?.superadmin);
    if ((args.action === 'promote') !== confirmed) {
      throw new Error('WhatsApp did not confirm the requested admin-role change. Please check the group participant list.');
    }
    const label = await resolveParticipantDisplayName(participant);
    await audit(stored, 'group_member_admin_role_updated', { memberJid: participant.id, action: args.action, verified: true });
    const displayLabel = label;
    return args.action === 'promote'
      ? 'Confirmed by WhatsApp: ' + displayLabel + ' is now a group admin.'
      : 'Confirmed by WhatsApp: ' + displayLabel + ' is no longer a group admin.';
  }

  if (toolName === 'get_group_settings') {
    const result = await db().query(
      'SELECT welcome_enabled,anti_spam_enabled,anti_link_enabled,allowed_domains,welcome_message,rules_message,settings FROM group_settings WHERE chat_id=$1',
      [stored.chatId]
    );
    const s = result.rows[0] || {};
    const extra = s.settings || {};
    return [
      'Group settings:',
      'Welcome: ' + (s.welcome_enabled ? 'ON' : 'OFF'),
      'Goodbye: ' + (extra.goodbye_enabled === false ? 'OFF' : 'ON'),
      'Anti-spam: ' + (s.anti_spam_enabled ? 'ON' : 'OFF'),
      'Trusted members: ' + ((extra.trusted_member_jids || []).length),
      'Anti-link: ' + (s.anti_link_enabled ? 'ON' : 'OFF'),
      'Allowed domains: ' + ((s.allowed_domains || []).join(', ') || 'none'),
      'Rules: ' + (s.rules_message ? s.rules_message : 'not configured')
    ].join('\n');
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

  if (toolName === 'set_group_anti_spam') {
    if (typeof args.enabled !== 'boolean') throw new Error('The anti-spam enabled value must be true or false.');
    await db().query('UPDATE group_settings SET anti_spam_enabled=$2,updated_at=now() WHERE chat_id=$1',[stored.chatId,args.enabled]);
    await audit(stored,'group_antispam_updated',{enabled:args.enabled});
    return 'Automatic spam and repeated-message moderation ' + (args.enabled ? 'enabled' : 'disabled') + ' for this group.';
  }

  if (toolName === 'list_trusted_group_members') {
    const result = await db().query("SELECT COALESCE(settings->'trusted_member_jids','[]'::jsonb) AS members FROM group_settings WHERE chat_id=$1",[stored.chatId]);
    const members = result.rows[0]?.members || [];
    return members.length ? 'Trusted group members:\n' + members.join('\n') : 'There are no trusted members configured for this group.';
  }

  if (toolName === 'trust_group_member' || toolName === 'untrust_group_member') {
    const memberJid = String(args.member_jid || '').trim();
    if (!memberJid || !memberJid.includes('@') || memberJid.length > 160) throw new Error('Provide the exact WhatsApp participant JID for that member.');
    const metadata = await sock.groupMetadata(stored.jid);
    const participant = (metadata.participants || []).find(p =>
      [p.id,p.lid,p.phoneNumber].filter(Boolean).includes(memberJid)
    );
    if (!participant) throw new Error('That JID is not a current participant in this group.');
    const canonical = participant.id || memberJid;
    if (toolName === 'trust_group_member') {
      await db().query("UPDATE group_settings SET settings=jsonb_set(settings,'{trusted_member_jids}',(SELECT to_jsonb(ARRAY(SELECT DISTINCT jsonb_array_elements_text(COALESCE(settings->'trusted_member_jids','[]'::jsonb)) UNION SELECT $2))),true),updated_at=now() WHERE chat_id=$1",[stored.chatId,canonical]);
      await audit(stored,'group_member_trusted',{memberJid:canonical});
      return 'Member added to this group’s trusted list.';
    }
    await db().query("UPDATE group_settings SET settings=jsonb_set(settings,'{trusted_member_jids}',(SELECT COALESCE(jsonb_agg(value),'[]'::jsonb) FROM jsonb_array_elements_text(COALESCE(settings->'trusted_member_jids','[]'::jsonb)) AS t(value) WHERE value<>$2),true),updated_at=now() WHERE chat_id=$1",[stored.chatId,canonical]);
    await audit(stored,'group_member_untrusted',{memberJid:canonical});
    return 'Member removed from this group’s trusted list.';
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
