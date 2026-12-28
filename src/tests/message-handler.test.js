import test from 'node:test';
import assert from 'node:assert/strict';
import { extractText } from '../whatsapp/message-handler.js';

test('extracts plain conversation text', () => {
  assert.equal(extractText({ conversation: 'Hello GMST' }), 'Hello GMST');
});

test('extracts extended text message', () => {
  assert.equal(extractText({ extendedTextMessage: { text: '!ai explain photosynthesis' } }), '!ai explain photosynthesis');
});

test('extracts media captions', () => {
  assert.equal(extractText({ imageMessage: { caption: 'Please explain this diagram' } }), 'Please explain this diagram');
  assert.equal(extractText({ videoMessage: { caption: 'Class recording' } }), 'Class recording');
});

test('unwraps ephemeral message wrappers', () => {
  assert.equal(extractText({
    ephemeralMessage: { message: { extendedTextMessage: { text: 'Temporary message' } } }
  }), 'Temporary message');
});

test('returns an empty string for unsupported message types', () => {
  assert.equal(extractText({ stickerMessage: { mimetype: 'image/webp' } }), '');
});
