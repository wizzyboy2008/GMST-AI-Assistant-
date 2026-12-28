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

  // NovaStack may return an asynchronous job ID instead of an audio URL.
  // Poll the documented GET /v1/voice/jobs/{jobId} endpoint using the same API key.
  const isAudioField = key => /^(audio_url|audioUrl|audio_uri|audioUri)$/i.test(key);
  const findUrlString = value => {
    if (typeof value === 'string') {
      const candidate = value.trim();
      try {
        const parsed = new URL(candidate);
        return parsed.protocol === 'https:' ? parsed.toString() : null;
      } catch { return null; }
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findUrlString(item);
        if (found) return found;
      }
    } else if (value && typeof value === 'object') {
      for (const child of Object.values(value)) {
        const found = findUrlString(child);
        if (found) return found;
      }
    }
    return null;
  };
  const findAudioUrl = value => {
    if (!value || typeof value !== 'object') return null;
    for (const [key, child] of Object.entries(value)) {
      if (isAudioField(key)) {
        // Preserve provider audio references verbatim here. They may be quoted
        // relative paths, which are normalized and host-validated after polling.
        if (typeof child === 'string' && child.trim()) return child;
        const direct = findUrlString(child);
        if (direct) return direct;
      }
      const nested = findAudioUrl(child);
      if (nested) return nested;
    }
    return null;
  };
  const describeAudioField = value => {
    const walk = object => {
      if (!object || typeof object !== 'object') return null;
      for (const [key, child] of Object.entries(object)) {
        if (isAudioField(key)) {
          if (typeof child === 'string') {
            try {
              const parsed = new URL(child.trim());
              return { type: 'string', protocol: parsed.protocol, hostname: parsed.hostname, hasPath: Boolean(parsed.pathname && parsed.pathname !== '/') };
            } catch (error) {
              // Show a redacted preview so malformed provider values can be diagnosed
              // without exposing signed query parameters or credentials.
              const preview = child.trim()
                .replace(/([?&][^=&#]+=)[^&]*/g, '$1[redacted]')
                .replace(/(Bearer\s+)[^\s]+/ig, '$1[redacted]')
                .slice(0, 180);
              return {
                type: 'string',
                validUrl: false,
                length: child.length,
                trimmedLength: child.trim().length,
                startsWithHttp: /^https?:\/\//i.test(child.trim()),
                preview: JSON.stringify(preview),
                parseError: error?.message || 'URL parse failed'
              };
            }
          }
          return { type: child === null ? 'null' : Array.isArray(child) ? 'array' : typeof child,
            keys: child && typeof child === 'object' ? Object.keys(child).slice(0, 12) : undefined };
        }
        const nested = walk(child);
        if (nested) return nested;
      }
      return null;
    };
    return walk(value) || { type: 'missing' };
  };
  const findJobId = value => {
    if (!value || typeof value !== 'object') return null;
    for (const [key, child] of Object.entries(value)) {
      if (/^(job_id|jobId)$/i.test(key) && typeof child === 'string') return child;
      const nested = findJobId(child);
      if (nested) return nested;
    }
    return null;
  };

  let audioUrl = findAudioUrl(payload);
  const jobId = findJobId(payload);
  if (!audioUrl && jobId) {
    if (!/^[a-zA-Z0-9_-]{6,200}$/.test(jobId)) {
      throw new Error('NovaStack returned an invalid voice job ID.');
    }
    const statusUrl = new URL(`https://api-novastack.vercel.app/v1/voice/jobs/${encodeURIComponent(jobId)}`);
    const deadline = Date.now() + 120000;
    let lastStatus = 'pending';
    while (Date.now() < deadline && !audioUrl) {
      await new Promise(resolve => setTimeout(resolve, 2500));
      const statusResponse = await fetch(statusUrl, {
        method: 'GET',
        headers: { 'x-api-key': apiKey, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(20000)
      });
      const statusText = await statusResponse.text();
      let statusPayload;
      try { statusPayload = JSON.parse(statusText); }
      catch { throw new Error('NovaStack job-status endpoint returned non-JSON data.'); }
      if (!statusResponse.ok || statusPayload?.success === false) {
        throw new Error(`NovaStack voice job check failed (${statusResponse.status}): ${String(statusPayload?.message || statusPayload?.error || 'unknown error').slice(0, 300)}`);
      }
      audioUrl = findAudioUrl(statusPayload);
      const statusValue = (() => {
        const walk = value => {
          if (!value || typeof value !== 'object') return null;
          for (const [key, child] of Object.entries(value)) {
            if (/^(status|state)$/i.test(key) && typeof child === 'string') return child.toLowerCase();
            const nested = walk(child);
            if (nested) return nested;
          }
          return null;
        };
        return walk(statusPayload);
      })();
      if (statusValue) lastStatus = statusValue;
      console.info('NovaStack voice job check', {
        jobId, status: lastStatus, audioUrlReady: Boolean(audioUrl),
        audioUrlField: describeAudioField(statusPayload),
        responseKeys: statusPayload && typeof statusPayload === 'object' ? Object.keys(statusPayload) : []
      });
      if (/^(failed|error|cancelled|canceled|rejected)$/i.test(lastStatus)) {
        throw new Error(`NovaStack voice job ended with status: ${lastStatus}.`);
      }
      if (audioUrl) break;
    }
    if (!audioUrl) throw new Error(`NovaStack voice job did not return an audio URL within 120 seconds (last status: ${lastStatus}).`);
  }
  if (typeof audioUrl !== 'string') {
    const keys = payload && typeof payload === 'object' ? Object.keys(payload).join(', ') : typeof payload;
    throw new Error(`NovaStack response contained neither an audio URL nor a job ID (top-level keys: ${keys || 'none'}).`);
  }

  // The provider currently returns a quoted, relative audio endpoint rather than a CDN URL.
  // Normalize it, resolve it against the API origin, and keep the host allowlist strict.
  let audioReference = audioUrl.trim();
  if (audioReference.startsWith('"') && audioReference.endsWith('"')) {
    try { audioReference = JSON.parse(audioReference); }
    catch { audioReference = audioReference.slice(1, -1); }
  }
  const apiOrigin = new URL(API_URL).origin;
  let parsedUrl;
  try { parsedUrl = new URL(audioReference, apiOrigin); }
  catch { throw new Error('NovaStack returned an invalid audio endpoint.'); }

  const isAllowedAudioHost = hostname =>
    hostname === 'api-novastack.vercel.app' ||
    hostname === 'cdn-novastack.vercel.app' ||
    hostname.endsWith('.cdn-novastack.vercel.app');

  if (parsedUrl.protocol !== 'https:' || !isAllowedAudioHost(parsedUrl.hostname) ||
      parsedUrl.username || parsedUrl.password) {
    throw new Error('NovaStack returned an untrusted audio URL.');
  }

  // Do not let fetch follow an unchecked redirect to an arbitrary host.
  let audioResponse;
  let downloadUrl = parsedUrl;
  for (let redirectCount = 0; redirectCount <= 3; redirectCount++) {
    const headers = { Accept: 'audio/mpeg, application/octet-stream, audio/*' };
    if (downloadUrl.hostname === 'api-novastack.vercel.app') {
      headers['x-api-key'] = apiKey;
    }
    audioResponse = await fetch(downloadUrl, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(45000)
    });
    if (![301, 302, 303, 307, 308].includes(audioResponse.status)) break;
    const location = audioResponse.headers.get('location');
    if (!location || redirectCount === 3) {
      throw new Error('NovaStack audio endpoint returned an invalid redirect.');
    }
    try { downloadUrl = new URL(location, downloadUrl); }
    catch { throw new Error('NovaStack audio endpoint returned an invalid redirect URL.'); }
    if (downloadUrl.protocol !== 'https:' || !isAllowedAudioHost(downloadUrl.hostname) ||
        downloadUrl.username || downloadUrl.password) {
      throw new Error('NovaStack audio endpoint redirected to an untrusted host.');
    }
  }
  if (!audioResponse.ok) {
    throw new Error(`NovaStack audio download failed (${audioResponse.status}).`);
  }

  const declaredLength = Number(audioResponse.headers.get('content-length') || 0);
  if (declaredLength > MAX_AUDIO_BYTES) throw new Error('NovaStack audio exceeds the 15 MB limit.');
  const audio = Buffer.from(await audioResponse.arrayBuffer());
  if (!audio.length || audio.length > MAX_AUDIO_BYTES) throw new Error('NovaStack returned empty or oversized audio.');
  return convertMp3ToOggOpus(audio);
}
