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

  const payload = await response.json();
  if (payload?.success === false) {
    throw new Error(String(payload.message || payload.error || 'NovaStack voice generation failed.'));
  }
  const audioUrl = payload?.audio_url || payload?.data?.audio_url;
  if (typeof audioUrl !== 'string') {
    throw new Error('NovaStack response did not contain an audio_url.');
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
