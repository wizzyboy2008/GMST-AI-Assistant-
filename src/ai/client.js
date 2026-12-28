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

export async function generateAIReply(text, history = []) {
  const model = process.env.XKIRO_MODEL || 'cohere/command-a';
  const response = await getClient().chat.completions.create({
    model,
    messages: [
      {
        role: 'system',
        content: process.env.AI_SYSTEM_PROMPT ||
          "You are GMST's helpful WhatsApp educational assistant. Be accurate, respectful, concise, and ask clarifying questions when needed."
      },
      ...history.slice(-12),
      { role: 'user', content: text }
    ],
    temperature: 0.4,
    max_tokens: 700
  });
  return response.choices?.[0]?.message?.content?.trim() || 'I could not generate a reply just now. Please try again.';
}
