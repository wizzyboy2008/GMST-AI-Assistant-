import 'dotenv/config';
import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import { resolveWhatsAppAccount, loadAuthState, markAccountStatus, purgeAuthState } from './auth-store.js';
import { handleIncomingMessage, syncGroupMetadata, syncWhatsAppContacts, syncLidMapping, syncKnownGroupMetadata, welcomeParticipants, goodbyeParticipants } from './message-handler.js';
import { handleQuizPollUpdates, resumeActiveQuizzes } from './quiz.js';

export class WhatsAppManager {
  constructor() {
    this.account = null;
    this.sock = null;
    this.qrDataUrl = null;
    this.pairingCode = null;
    this.state = 'disconnected';
    this.reconnectTimer = null;
    this.reconnectDelay = 2000;
    this.intentionalLogout = false;
    this.starting = false;
  }

  status() {
    return {
      state: this.state,
      account: this.account ? { id: this.account.id, jid: this.account.jid } : null,
      qr: this.qrDataUrl,
      pairingCode: this.pairingCode
    };
  }

  async start() {
    if (this.starting || this.state === 'connected') return this.status();
    this.starting = true;
    try {
      this.account ??= await resolveWhatsAppAccount();
      const { state, saveCreds } = await loadAuthState(this.account.id);
      const { version } = await fetchLatestBaileysVersion();
      this.state = 'connecting';
      await markAccountStatus(this.account.id, 'connecting');
      const sock = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: false,
        markOnlineOnConnect: false,
        syncFullHistory: false,
        generateHighQualityLinkPreview: false,
        getMessage: async () => undefined
      });
      this.sock = sock;
      sock.ev.on('creds.update', async (update) => {
        Object.assign(state.creds, update);
        await saveCreds().catch(error => console.error('Auth credential save failed:', error.message));
      });
      sock.ev.on('connection.update', async (update) => {
        if (update.qr) {
          this.qrDataUrl = await QRCode.toDataURL(update.qr, { margin: 1, width: 280 });
          this.pairingCode = null;
          this.state = 'qr';
        }
        if (update.connection === 'connecting') this.state = 'connecting';
        if (update.connection === 'open') {
          this.state = 'connected';
          this.qrDataUrl = null;
          this.pairingCode = null;
          this.reconnectDelay = 2000;
          this.account.jid = sock.user?.id || null;
          await markAccountStatus(this.account.id, 'connected', this.account.jid);
          console.log('WhatsApp connected.');
          syncKnownGroupMetadata(sock).catch(error => console.error('Initial group contact sync failed:', error.message));
          resumeActiveQuizzes(sock).catch(error => console.error('Active quiz restore failed:', error.message));
        }
        if (update.connection === 'close') {
          const disconnectError = update.lastDisconnect?.error;
          const code = disconnectError?.output?.statusCode ?? disconnectError?.statusCode;
          this.sock = null;
          if (code === DisconnectReason.loggedOut || this.intentionalLogout) {
            this.state = 'logged_out';
            await purgeAuthState(this.account.id);
            this.intentionalLogout = false;
            console.log('WhatsApp logged out; encrypted auth rows purged from Neon.');
            return;
          }
          this.state = 'disconnected';
          await markAccountStatus(this.account.id, 'disconnected').catch(() => {});
          this.scheduleReconnect();
        }
      });
      // Keep WhatsApp's contact directory and LID-to-phone aliases synchronized.
      sock.ev.on('contacts.upsert', (contacts) => {
        syncWhatsAppContacts(contacts || []).catch(error => console.error('WhatsApp contact upsert sync failed:', error.message));
      });
      sock.ev.on('contacts.update', (contacts) => {
        syncWhatsAppContacts(contacts || []).catch(error => console.error('WhatsApp contact update sync failed:', error.message));
      });
      sock.ev.on('lid-mapping.update', (mapping) => {
        syncLidMapping(mapping).catch(error => console.error('WhatsApp LID mapping sync failed:', error.message));
      });
      sock.ev.on('messaging-history.set', ({ contacts } = {}) => {
        if (Array.isArray(contacts) && contacts.length) {
          syncWhatsAppContacts(contacts).catch(error => console.error('WhatsApp history contact sync failed:', error.message));
        }
      });
      sock.ev.on('group-participants.update', async (event) => {
        try {
          await syncGroupMetadata(sock, event.id);
          if (event.action === 'add') {
            await welcomeParticipants(sock, event.id, event.participants || [], this.account.id);
          } else if (event.action === 'remove' || event.action === 'leave') {
            await goodbyeParticipants(sock, event.id, event.participants || [], this.account.id);
          }
        } catch (error) { console.error('Group participant event failed:', error.message); }
      });
      sock.ev.on('groups.upsert', async (groups) => {
        for (const group of groups) {
          try { await syncGroupMetadata(sock, group.id); }
          catch (error) { console.error('Group metadata sync failed:', error.message); }
        }
      });
      sock.ev.on('messages.update', (updates) => {
        handleQuizPollUpdates(sock, updates).catch(error => console.error('Quiz vote update handler failed:', error.message));
      });
      sock.ev.on('messages.upsert', async ({ type, messages }) => {
        if (type !== 'notify') return;
        for (const message of messages) {
          handleIncomingMessage(sock, this.account.id, message).catch(error => {
            console.error('Incoming message handler failed:', error.message);
          });
        }
      });
      return this.status();
    } catch (error) {
      this.state = 'error';
      console.error('WhatsApp startup failed:', error.message);
      throw error;
    } finally {
      this.starting = false;
    }
  }

  scheduleReconnect() {
    if (this.reconnectTimer || this.intentionalLogout) return;
    const delay = this.reconnectDelay;
    const max = Number(process.env.BOT_RECONNECT_MAX_DELAY_MS || 60000);
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, max);
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      try { await this.start(); }
      catch { this.scheduleReconnect(); }
    }, delay);
  }

  async requestPairingCode(phoneNumber) {
    if (!this.sock) throw new Error('Start WhatsApp connection first, then request a pairing code.');
    const digits = String(phoneNumber || '').replace(/\D/g, '');
    if (digits.length < 8) throw new Error('Provide the WhatsApp phone number with country code.');
    this.pairingCode = await this.sock.requestPairingCode(digits);
    return this.pairingCode;
  }

  async logout() {
    if (!this.account) this.account = await resolveWhatsAppAccount();
    this.intentionalLogout = true;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    try {
      if (this.sock) await this.sock.logout();
      await purgeAuthState(this.account.id);
      this.sock = null;
      this.state = 'logged_out';
      this.qrDataUrl = null;
      this.pairingCode = null;
    } catch (error) {
      this.intentionalLogout = false;
      throw error;
    }
    return { state: this.state };
  }
}

export const whatsapp = new WhatsAppManager();
