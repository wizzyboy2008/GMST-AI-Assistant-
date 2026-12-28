const API_URL = 'https://api-novastack.vercel.app/v1/voice/novastack-1.0-voice';
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

export async function generateNovaStackVoice(text) {
  const apiKey = process.env.NOVASTACK_API_KEY;
  if (!apiKey) throw new Error('NOVASTACK_API_KEY is not configured.');

  const voice = process.env.NOVASTACK_VOICE || 'en-US-AriaNeural';
  const format = 'opus';
  const response = await fetch(`${API_URL}?voice=${encodeURIComponent(voice)}&format=${format}`, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: JSON.stringify({ text }),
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
    headers: { Accept: 'audio/ogg, audio/opus, application/octet-stream' },
    signal: AbortSignal.timeout(45000)
  });
  if (!audioResponse.ok) throw new Error(`NovaStack audio download failed (${audioResponse.status}).`);

  const declaredLength = Number(audioResponse.headers.get('content-length') || 0);
  if (declaredLength > MAX_AUDIO_BYTES) throw new Error('NovaStack audio exceeds the 15 MB limit.');
  const audio = Buffer.from(await audioResponse.arrayBuffer());
  if (!audio.length || audio.length > MAX_AUDIO_BYTES) throw new Error('NovaStack returned empty or oversized audio.');
  if (audio.subarray(0, 4).toString('ascii') !== 'OggS') {
    throw new Error('NovaStack OPUS output is not an OGG container; refusing to send it as a WhatsApp voice note.');
  }
  return audio;
}
