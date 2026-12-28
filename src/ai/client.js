import 'dotenv/config';
import OpenAI from 'openai';

let client;
function getClient() {
  if (!process.env.XKIRO_API_KEY) throw new Error('XKIRO_API_KEY is not configured.');
  client ??= new OpenAI({
    apiKey: process.env.XKIRO_API_KEY,
    baseURL: process.env.XKIRO_BASE_URL || 'https://api.xkiro.com/v1'
  });
  return client;
}

export async function generateAIReply(text, history = [], options = {}) {
  const model = process.env.XKIRO_MODEL || 'cohere/command-a';
  const systemPrompt = options.systemPrompt || process.env.AI_SYSTEM_PROMPT ||
    "You are GMST's helpful WhatsApp educational assistant. Be accurate, respectful, concise, and ask clarifying questions when needed.";
  const response = await getClient().chat.completions.create({
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      ...history.slice(-12),
      { role: 'user', content: text }
    ],
    temperature: 0.4,
    max_tokens: options.maxTokens || 350
  }, { timeout: options.timeoutMs || 25000, signal: options.signal });
  return response.choices?.[0]?.message?.content?.trim() || 'GMST support is available at +234 707 567 3726. Please message the support team for direct assistance.';
}


// OpenAI-compatible tool-calling entry point used for WhatsApp group operations.
export async function generateAIWithTools(text, history = [], tools = [], options = {}) {
  const model = process.env.XKIRO_MODEL || 'cohere/command-a';
  const systemPrompt = options.systemPrompt ||
    "You are GMST AI, an educational WhatsApp assistant. Understand natural language. When a group administrator asks to change a group setting, call the matching tool instead of giving instructions. Never claim a change was made unless the tool result confirms it. Do not invent settings or permissions.";
  const response = await getClient().chat.completions.create({
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      ...history.slice(-12),
      { role: 'user', content: text }
    ],
    tools,
    tool_choice: 'auto',
    parallel_tool_calls: false,
    temperature: 0.2,
    max_tokens: options.maxTokens || 500
  }, { timeout: options.timeoutMs || 25000, signal: options.signal });
  return response.choices?.[0]?.message || { role: 'assistant', content: '' };
}
