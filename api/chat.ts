import type { VercelRequest, VercelResponse } from '@vercel/node';

// Server-side proxy for all Groq chat calls. The browser calls /api/chat,
// and only this file ever sees the key. In Vercel's Environment Variables set
// GROQ_API_KEY (no VITE_ prefix), same as the translate function.
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile';

const MAX_MESSAGES = 30;
const MAX_CONTENT_CHARS = 6000;
const MAX_TOKENS_CAP = 1000;

interface ChatMessage {
  role: string;
  content: string;
}

interface ChatRequestBody {
  messages?: ChatMessage[];
  max_tokens?: number;
  response_format?: { type: string };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!GROQ_API_KEY) {
    console.error('GROQ_API_KEY is not set in the environment');
    return res.status(500).json({ error: 'Server is missing GROQ_API_KEY' });
  }

  const { messages, max_tokens, response_format } = (req.body ?? {}) as ChatRequestBody;

  const valid =
    Array.isArray(messages) &&
    messages.length > 0 &&
    messages.length <= MAX_MESSAGES &&
    messages.every(
      (m) =>
        m &&
        ['system', 'user', 'assistant'].includes(m.role) &&
        typeof m.content === 'string' &&
        m.content.length <= MAX_CONTENT_CHARS
    );

  if (!valid) {
    return res.status(400).json({ error: 'Request must include a valid messages[] array' });
  }

  try {
    const groqResponse = await fetch(GROQ_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        max_tokens: Math.min(Number(max_tokens) || 500, MAX_TOKENS_CAP),
        ...(response_format?.type === 'json_object' ? { response_format: { type: 'json_object' } } : {}),
      }),
    });

    const data = await groqResponse.json();
    if (!groqResponse.ok) {
      console.error('Groq API error:', data);
    }
    return res.status(groqResponse.status).json(data);
  } catch (error) {
    console.error('Chat request failed:', error);
    return res.status(502).json({ error: 'Could not reach the AI service' });
  }
}
