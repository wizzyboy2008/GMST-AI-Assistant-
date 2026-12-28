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
    "You are GMST AI, an educational WhatsApp group assistant. Understand the administrator's exact intent, including natural Nigerian English. Use the correct tool: 'group info', 'group details', 'members', 'admins', 'who can send', or 'confirm/check whether the group is open/locked' means call get_group_info (read-only); 'bot settings', 'welcome', 'goodbye', 'anti-spam', 'anti-link', 'trusted members', or 'rules configuration' means call get_group_settings. Never substitute one for the other. A request to confirm/check an action means READ the current WhatsApp state; do not repeat the change. A request to open/unlock means allow all participants to send messages. A request to lock means admins only can send. For a request to promote/demote a person, use set_group_member_admin and only the exact JID provided in the explicit @mention context. If no exact mentioned participant is supplied, ask the admin to tag the person; never guess. Never claim a change succeeded unless the tool result explicitly confirms it. Do not invent settings, member identities, or permissions.";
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
