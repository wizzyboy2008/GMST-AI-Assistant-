import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpegPath from 'ffmpeg-static';

const API_URL = 'https://api-novastack.vercel.app/v1/voice/novastack-1.0-voice';
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

async function convertMp3ToOggOpus(input) {
  if (!ffmpegPath) throw new Error('FFmpeg binary is unavailable.');
  const dir = await mkdtemp(join(tmpdir(), 'gmst-novastack-'));
  const source = join(dir, 'source.mp3');
  const output = join(dir, 'voice.ogg');
  try {
    await writeFile(source, input);
    await new Promise((resolve, reject) => {
      const child = spawn(ffmpegPath, [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', source, '-vn', '-ac', '1', '-ar', '48000',
        '-c:a', 'libopus', '-b:a', '32k', '-application', 'voip',
        '-f', 'ogg', output
      ], { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', chunk => { stderr += chunk.toString(); });
      child.once('error', reject);
      child.once('close', code => code === 0
        ? resolve()
        : reject(new Error(`FFmpeg audio conversion failed (code ${code}): ${stderr.slice(-800)}`)));
    });
    const audio = await readFile(output);
    if (audio.subarray(0, 4).toString('ascii') !== 'OggS') {
      throw new Error('FFmpeg did not produce a valid OGG container.');
    }
    return audio;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function generateNovaStackVoice(text) {
  const apiKey = process.env.NOVASTACK_API_KEY;
  if (!apiKey) throw new Error('NOVASTACK_API_KEY is not configured.');

  const voice = process.env.NOVASTACK_VOICE || 'en-US-AriaNeural';
  const endpoint = new URL(API_URL);
  endpoint.searchParams.set('voice', voice);

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    // NovaStack requires the voice in the query string and the text as input.
    body: JSON.stringify({ input: text }),
    signal: AbortSignal.timeout(45000)
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`NovaStack voice request failed (${response.status}): ${detail}`);
  }

  const responseText = await response.text();
  let payload;
  try {
    payload = JSON.parse(responseText);
  } catch {
    const preview = responseText.slice(0, 1200);
    console.error('NovaStack returned non-JSON response', {
      contentType: response.headers.get('content-type'),
      bodyPreview: preview
    });
    throw new Error('NovaStack returned a non-JSON voice response.');
  }

  // Capture the response shape without exposing credentials or large audio data.
  const redact = (value, key = '') => {
    if (/key|token|secret|authorization|credential/i.test(key)) return '[redacted]';
    if (typeof value === 'string') {
      if (value.startsWith('https://') || value.startsWith('http://')) {
        try {
          const u = new URL(value);
          for (const name of [...u.searchParams.keys()]) {
            if (/key|token|secret|signature|auth/i.test(name)) u.searchParams.set(name, '[redacted]');
          }
          return u.toString().slice(0, 500);
        } catch { return value.slice(0, 500); }
      }
      return value.length > 500 ? `[string length=${value.length}]` : value;
    }
    if (Array.isArray(value)) return value.slice(0, 5).map(item => redact(item));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).slice(0, 30).map(([k, v]) => [k, redact(v, k)]));
    }
    return value;
  };
  console.info('NovaStack voice response structure', {
    status: response.status,
    contentType: response.headers.get('content-type'),
    payload: redact(payload)
  });

  if (payload?.success === false) {
    throw new Error(String(payload.message || payload.error || 'NovaStack voice generation failed.'));
  }

  const candidates = [
    payload?.audio_url, payload?.audioUrl, payload?.url,
    payload?.data?.audio_url, payload?.data?.audioUrl, payload?.data?.url,
    payload?.result?.audio_url, payload?.result?.audioUrl, payload?.result?.url,
    payload?.audio?.url, payload?.data?.audio?.url, payload?.result?.audio?.url
  ];
  const audioUrl = candidates.find(value => typeof value === 'string' && value.startsWith('https://'));
  if (typeof audioUrl !== 'string') {
    const keys = payload && typeof payload === 'object' ? Object.keys(payload).join(', ') : typeof payload;
    throw new Error(`NovaStack response contained no recognised audio URL (top-level keys: ${keys || 'none'}).`);
  }

  const parsedUrl = new URL(audioUrl);
  if (parsedUrl.protocol !== 'https:' ||
      !(parsedUrl.hostname === 'cdn-novastack.vercel.app' ||
        parsedUrl.hostname.endsWith('.cdn-novastack.vercel.app'))) {
    throw new Error('NovaStack returned an untrusted audio URL.');
  }

  const audioResponse = await fetch(parsedUrl, {
    headers: { Accept: 'audio/mpeg, application/octet-stream' },
    signal: AbortSignal.timeout(45000)
  });
  if (!audioResponse.ok) throw new Error(`NovaStack audio download failed (${audioResponse.status}).`);

  const declaredLength = Number(audioResponse.headers.get('content-length') || 0);
  if (declaredLength > MAX_AUDIO_BYTES) throw new Error('NovaStack audio exceeds the 15 MB limit.');
  const audio = Buffer.from(await audioResponse.arrayBuffer());
  if (!audio.length || audio.length > MAX_AUDIO_BYTES) throw new Error('NovaStack returned empty or oversized audio.');
  return convertMp3ToOggOpus(audio);
}
