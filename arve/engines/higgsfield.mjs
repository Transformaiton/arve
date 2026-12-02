// Higgsfield (Seedance and the other models on the same account).
//
// The user's own Higgsfield key id and secret, from https://console.higgsfield.ai .
// Auth is `Authorization: Key KEY_ID:KEY_SECRET` against https://api.higgsfield.ai .
// Generation is asynchronous: POST a model endpoint, then poll status_url.
// Docs: https://docs.higgsfield.ai/docs/quickstart
//
// 0.1.0 wires the credentials, the request shape and a no-spend credential check.
// It does not submit a generation, so opening Settings cannot spend the balance.
// submitGeneration() is the call the next step will make after a confirm.

export const HIGGSFIELD_BASE = 'https://api.higgsfield.ai';

/** Models ARVE knows how to ask for. Add an id from the Higgsfield docs; the client does not change. */
export const HIGGSFIELD_MODELS = [
  {
    id: 'bytedance/seedance-2.5/text-to-video',
    label: 'Seedance 2.5',
    kind: 'text-to-video',
    docs: 'https://docs.higgsfield.ai/docs/models/seedance-2-5/text-to-video',
  },
];

const NIL_STATUS = `${HIGGSFIELD_BASE}/requests/00000000-0000-0000-0000-000000000000/status`;

export function authHeader(keyId, secret) {
  if (!keyId || !secret) throw new Error('Add your Higgsfield key id and secret in Settings.');
  return `Key ${keyId}:${secret}`;
}

/** The POST ARVE will send when generation is turned on. No network. */
export function generationRequest({model = HIGGSFIELD_MODELS[0].id, prompt, aspectRatio = '9:16', duration = 5, resolution = '720p'} = {}) {
  if (!prompt || !String(prompt).trim()) throw new Error('A prompt is required.');
  if (!HIGGSFIELD_MODELS.some(item => item.id === model) && !/^[\w./-]{3,120}$/.test(model)) throw new Error('Unknown Higgsfield model id.');
  return {
    method: 'POST',
    url: `${HIGGSFIELD_BASE}/${model}`,
    body: {
      prompt: String(prompt).trim(),
      aspect_ratio: aspectRatio,
      duration,
      resolution,
      output_format: 'mp4',
    },
  };
}

/**
 * Credential check that does not start a job. Higgsfield returns 401 for a bad
 * key and 404 for an unknown request id, which is what a good key looks like here.
 */
export async function probeHiggsfield({keyId, secret, fetchImpl = fetch, timeoutMs = 20000} = {}) {
  if (!keyId || !secret) return {ok: false, detail: 'Add your Higgsfield key id and secret from console.higgsfield.ai.'};
  try {
    const response = await fetchImpl(NIL_STATUS, {
      headers: {authorization: authHeader(keyId, secret)},
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 401) return {ok: false, detail: 'Higgsfield rejected that key id or secret.'};
    return {ok: true, detail: `Higgsfield answered ${response.status}. No video was requested, so this did not spend credit.`};
  } catch (error) {
    return {ok: false, detail: error.message};
  }
}

/** Submit a generation. Not called by the app in 0.1.0. `fetchImpl` is injectable for tests. */
export async function submitGeneration({keyId, secret, fetchImpl = fetch, timeoutMs = 30000, ...request}) {
  const planned = generationRequest(request);
  const response = await fetchImpl(planned.url, {
    method: 'POST',
    headers: {'content-type': 'application/json', authorization: authHeader(keyId, secret)},
    body: JSON.stringify(planned.body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || payload.error || `Higgsfield answered ${response.status}.`);
  return {status: payload.status ?? 'queued', requestId: payload.request_id ?? null, statusUrl: payload.status_url ?? null};
}
