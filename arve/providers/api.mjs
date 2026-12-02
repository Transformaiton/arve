// API-key fallback. A key from the provider's own console, not a website login.
// Chat only: these calls cannot edit files on disk. Editing needs a CLI provider.
import {apiMessages, systemPrompt} from './prompt.mjs';

export const API_PROVIDERS = [
  {
    id: 'anthropic-api',
    kind: 'api',
    label: 'Anthropic API key',
    detail: 'A key from console.anthropic.com. This chats. It does not edit the video files; use Claude Code for edits.',
    edits: false,
    login: 'Create a key in the Anthropic console. Signing in at claude.ai does not create this key.',
    defaultModel: 'claude-sonnet-4-5',
  },
  {
    id: 'openai-api',
    kind: 'api',
    label: 'OpenAI API key',
    detail: 'A key from platform.openai.com. This chats. It does not edit the video files; use the Codex CLI for edits.',
    edits: false,
    login: 'Create a key on the OpenAI platform. A ChatGPT.com login does not give third-party apps API access.',
    defaultModel: 'gpt-4.1',
  },
  {
    id: 'xai-api',
    kind: 'api',
    label: 'xAI API key',
    detail: 'A key from console.x.ai. This chats. It does not edit the video files.',
    edits: false,
    login: 'Create a key in the xAI console. A grok.x.ai website login does not give third-party apps API access.',
    defaultModel: 'grok-3',
  },
];

const ENDPOINTS = {
  'anthropic-api': 'https://api.anthropic.com/v1/messages',
  'openai-api': 'https://api.openai.com/v1/chat/completions',
  'xai-api': 'https://api.x.ai/v1/chat/completions',
};

async function post(url, headers, body, fetchImpl, timeoutMs) {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {'content-type': 'application/json', ...headers},
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload.error?.message || payload.error || payload.message || response.statusText;
    throw new Error(typeof message === 'string' ? message : `The API answered ${response.status}.`);
  }
  return payload;
}

export async function probeApi(provider, {key, fetchImpl = fetch, timeoutMs = 20000} = {}) {
  if (!key) return {ok: false, detail: provider.login};
  try {
    if (provider.id === 'anthropic-api') {
      const response = await fetchImpl('https://api.anthropic.com/v1/models', {
        headers: {'x-api-key': key, 'anthropic-version': '2023-06-01'},
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`Anthropic answered ${response.status}. Check the key.`);
      return {ok: true, detail: 'Anthropic accepted the key.'};
    }
    const url = provider.id === 'xai-api' ? 'https://api.x.ai/v1/models' : 'https://api.openai.com/v1/models';
    const response = await fetchImpl(url, {headers: {authorization: `Bearer ${key}`}, signal: AbortSignal.timeout(timeoutMs)});
    if (!response.ok) throw new Error(`${provider.label} answered ${response.status}. Check the key.`);
    return {ok: true, detail: `${provider.label} accepted the key.`};
  } catch (error) {
    return {ok: false, detail: error.message};
  }
}

export async function completeApi(provider, messages, {key, model, fetchImpl = fetch, timeoutMs = 120000} = {}) {
  if (!key) throw new Error(provider.login);
  const chosen = model || provider.defaultModel;
  if (provider.id === 'anthropic-api') {
    const payload = await post(ENDPOINTS[provider.id], {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    }, {
      model: chosen,
      max_tokens: 4096,
      system: systemPrompt(),
      messages: apiMessages(messages),
    }, fetchImpl, timeoutMs);
    const text = (payload.content ?? []).filter(part => part.type === 'text').map(part => part.text).join('\n').trim();
    if (!text) throw new Error('Anthropic returned no text.');
    return {text, provider: provider.id, model: chosen};
  }
  const payload = await post(ENDPOINTS[provider.id], {authorization: `Bearer ${key}`}, {
    model: chosen,
    messages: [{role: 'system', content: systemPrompt()}, ...apiMessages(messages)],
  }, fetchImpl, timeoutMs);
  const text = payload.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error(`${provider.label} returned no text.`);
  return {text, provider: provider.id, model: chosen};
}
