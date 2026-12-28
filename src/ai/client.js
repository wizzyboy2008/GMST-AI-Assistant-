import 'dotenv/config';
import OpenAI, { toFile } from 'openai';
import ffmpegPath from 'ffmpeg-static';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const execFileAsync = promisify(execFile);

let client;
function getClient() {
  if (!process.env.XKIRO_API_KEY) throw new Error('XKIRO_API_KEY is not configured.');
  client ??= new OpenAI({
    apiKey: process.env.XKIRO_API_KEY,
    baseURL: process.env.XKIRO_BASE_URL || 'https://api.xkiro.com/v1'
  });
  return client;
}

let visionModelCache = null;
export async function resolveVisionModel() {
  if (process.env.XKIRO_VISION_MODEL) return process.env.XKIRO_VISION_MODEL;
  if (visionModelCache && visionModelCache.expiresAt > Date.now()) return visionModelCache.id;
  const catalog = await getClient().models.list();
  const candidates = (catalog.data || []).filter(model =>
    model.capabilities?.vision === true &&
    model.capabilities?.tools === true &&
    model.access?.available === true &&
    ['free', 'plan'].includes(model.billing)
  );
  candidates.sort((a, b) => (a.access_tier === 'free' ? 0 : 1) - (b.access_tier === 'free' ? 0 : 1));
  if (!candidates.length) {
    throw new Error('No vision-capable xKiro model with tool support is currently available on this API key without wallet billing. Set XKIRO_VISION_MODEL only after confirming access and pricing.');
  }
  visionModelCache = { id: candidates[0].id, expiresAt: Date.now() + 5 * 60 * 1000 };
  return visionModelCache.id;
}

export async function transcribeAudio(buffer, filename = 'voice-note.ogg', mimeType = 'audio/ogg') {
  const model = process.env.XKIRO_TRANSCRIPTION_MODEL || 'openai/gpt-4o-mini-transcribe';
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'gmst-audio-'));
  try {
    const inputPath = path.join(tempDir, 'incoming-audio');
    const outputPath = path.join(tempDir, 'voice-note.mp3');
    await writeFile(inputPath, buffer);
    if (!ffmpegPath) throw new Error('Audio conversion is unavailable on this host.');
    await execFileAsync(ffmpegPath, ['-y', '-i', inputPath, '-vn', '-ar', '16000', '-ac', '1', outputPath], { timeout: 30000 });
    const converted = await readFile(outputPath);
    const file = await toFile(converted, 'voice-note.mp3', { type: 'audio/mpeg' });
    const result = await getClient().audio.transcriptions.create({ file, model });
    return String(result?.text || '').trim();
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

export async function searchLiveWeb(query, maxResults = 5, options = {}) {
  if (!process.env.XKIRO_API_KEY) throw new Error('XKIRO_API_KEY is not configured.');
  const base = (process.env.XKIRO_BASE_URL || 'https://api.xkiro.com/v1').replace(/\/$/, '');
  const response = await fetch(base + '/search', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.XKIRO_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'xkiro/web-search',
      query: String(query || '').slice(0, 400),
      max_results: Math.min(20, Math.max(1, Number(maxResults) || 5)),
      ...(options.recency ? { search_recency_filter: options.recency } : {}),
      allow_wallet_charge: false
    }),
    signal: AbortSignal.timeout(60000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || `Live web search failed (HTTP ${response.status}).`);
  return (data.results || []).map(item => ({
    title: item.title || '',
    url: item.url || '',
    snippet: item.snippet || '',
    source: item.source || '',
    published_at: item.publishedDate || item.published_at || item.date || null
  }));
}

export async function generateAIReply(text, history = [], options = {}) {
  const model = options.model || process.env.XKIRO_MODEL || 'cohere/command-a';
  const systemPrompt = options.systemPrompt || process.env.AI_SYSTEM_PROMPT ||
    "You are GMST's helpful WhatsApp educational assistant. Be accurate, respectful, concise, and ask clarifying questions when needed.";
  const response = await getClient().chat.completions.create({
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      ...history.slice(-12),
      { role: 'user', content: Array.isArray(options.images) && options.images.length
        ? [...options.images, { type: 'text', text }]
        : text }
    ],
    temperature: 0.4,
    max_tokens: options.maxTokens || 350
  }, { timeout: options.timeoutMs || 25000, signal: options.signal });
  return response.choices?.[0]?.message?.content?.trim() || '';
}


// OpenAI-compatible multi-step tool orchestrator. The model receives each tool
// result and may call another tool until it has enough evidence to answer.
export async function generateAIWithTools(text, history = [], tools = [], options = {}) {
  const model = options.model || process.env.XKIRO_MODEL || 'cohere/command-a';
  const systemPrompt = options.systemPrompt ||
    "You are GMST AI, an educational WhatsApp group assistant. Understand natural Nigerian English. Inspect tool descriptions and choose the capabilities that can supply the requested facts. You may call multiple tools in sequence when one result is incomplete or points to another source. Never invent identities or claim an action succeeded without a verified tool result. Distinguish actual WhatsApp group information from saved bot settings. For group info, members, admins, ownership and messaging permissions, inspect WhatsApp metadata. For contact names, use contact/participant identity information. For changes, verify permissions and use only the relevant action tool. The current speaker identity is supplied in context; do not confuse the speaker with the person being discussed.";
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-12),
    { role: 'user', content: Array.isArray(options.images) && options.images.length
      ? [{ type: 'text', text }, ...options.images]
      : text }
  ];
  const outcomes = [];
  const maxRounds = Math.min(6, Math.max(1, Number(options.maxToolRounds) || 5));
  const maxCalls = Math.min(12, Math.max(1, Number(options.maxToolCalls) || 8));
  let callCount = 0;
  let finalContent = '';
  let needsFinalSynthesis = false;

  for (let round = 0; round < maxRounds; round++) {
    const response = await getClient().chat.completions.create({
      model,
      messages,
      tools,
      tool_choice: 'auto',
      parallel_tool_calls: false,
      temperature: 0.2,
      max_tokens: options.maxTokens || 650
    }, { timeout: options.timeoutMs || 25000, signal: options.signal });
    const assistantMessage = response.choices?.[0]?.message || {};
    const toolCalls = Array.isArray(assistantMessage.tool_calls) ? assistantMessage.tool_calls : [];
    finalContent = String(assistantMessage.content || '').trim();

    if (!toolCalls.length) { needsFinalSynthesis = false; break; }
    needsFinalSynthesis = true;
    messages.push({
      role: 'assistant',
      content: assistantMessage.content || null,
      tool_calls: toolCalls
    });

    let executedThisRound = 0;
    for (const call of toolCalls) {
      if (callCount >= maxCalls) {
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ error: 'Tool-call safety limit reached. Answer using the verified information already retrieved.' })
        });
        continue;
      }
      callCount++;
      executedThisRound++;
      const name = call.function?.name;
      let args;
      try {
        args = JSON.parse(call.function?.arguments || '{}');
        if (!name || typeof options.executeTool !== 'function') {
          throw new Error('Tool execution is not configured.');
        }
        const result = await options.executeTool(name, args);
        outcomes.push({ name, args, result });
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ result })
        });
      } catch (error) {
        const message = String(error?.message || 'Tool execution failed').slice(0, 1200);
        outcomes.push({ name, args: args || {}, error: message });
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify({ error: message })
        });
      }
    }
    if (!executedThisRound || callCount >= maxCalls) break;
  }

  if (needsFinalSynthesis) {
    const finalResponse = await getClient().chat.completions.create({
      model,
      messages: [
        ...messages,
        { role: 'system', content: 'Tool execution is complete. Do not request more tools. Synthesize only the verified tool results already present into a concise, direct answer. State clearly when information was unavailable.' }
      ],
      temperature: 0.2,
      max_tokens: options.maxTokens || 650
    }, { timeout: options.timeoutMs || 25000, signal: options.signal });
    finalContent = String(finalResponse.choices?.[0]?.message?.content || '').trim();
  }

  // Leave empty output empty so the caller can request an AI-generated recovery;
  // never disguise a hardcoded fallback as the model's answer.
  return { role: 'assistant', content: finalContent, outcomes, toolCallCount: callCount };
}
