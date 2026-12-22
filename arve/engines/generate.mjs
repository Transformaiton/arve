// Turn a planned request into headers with the real key, and record the clip.
import {createWriteStream, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import {root} from '../../pipeline/tools.mjs';
import {buildRequest, modelById, modelsFor, providerById, probeRequest} from './catalog.mjs';
import {credentials, readEngines} from './user-keys.mjs';

function headersFor(provider, creds) {
  if (provider === 'higgsfield') {
    if (!creds.keyId || !creds.secret) throw new Error('Add your Higgsfield key id and secret in Settings.');
    return {authorization: `Key ${creds.keyId}:${creds.secret}`, 'content-type': 'application/json'};
  }
  if (provider === 'kie') {
    if (!creds.key) throw new Error('Add your Kie.ai key in Settings.');
    return {authorization: `Bearer ${creds.key}`, 'content-type': 'application/json'};
  }
  if (provider === 'muapi') {
    if (!creds.key) throw new Error('Add your muapi.ai key in Settings.');
    return {'x-api-key': creds.key, 'content-type': 'application/json'};
  }
  if (!creds.key) throw new Error('Add your Gemini API key in Settings. A Google AI Pro plan cannot be connected directly.');
  return {'x-goog-api-key': creds.key, 'content-type': 'application/json'};
}

export function planGeneration(input, engines = readEngines()) {
  const provider = input.provider || engines.selected;
  const creds = credentials(provider, engines);
  const planned = buildRequest({...input, provider, model: input.model || creds.model});
  return {provider, planned, account: providerById(provider)};
}

function explain(status, provider) {
  if (status === 401 || status === 403) return `${providerById(provider).label} rejected that key.`;
  return `${providerById(provider).label} answered ${status}. No video was requested, so this did not spend credit.`;
}

export async function testKey(provider, {fetchImpl = fetch, engines = readEngines()} = {}) {
  const creds = credentials(provider, engines);
  let headers;
  try { headers = headersFor(provider, creds); }
  catch (error) { return {ok: false, detail: error.message}; }
  const probe = probeRequest(provider);
  try {
    const response = await fetchImpl(probe.url, {method: probe.method, headers, signal: AbortSignal.timeout(20000)});
    if (response.status === 401 || response.status === 403) return {ok: false, detail: explain(response.status, provider)};
    return {ok: true, detail: explain(response.status, provider)};
  } catch (error) {
    return {ok: false, detail: error.message};
  }
}

function videoUrlFrom(payload) {
  let fromJson = null;
  if (typeof payload.data?.resultJson === 'string') {
    try { fromJson = JSON.parse(payload.data.resultJson).resultUrls?.[0]; } catch { /* not a result yet */ }
  }
  const step = payload.steps?.flatMap(item => item.content || []).find(part => part?.type === 'video');
  return payload.video?.url || payload.video_url || payload.outputs?.[0] || payload.data?.video_url || fromJson || step?.uri || null;
}

const mimeFor = url => {
  const lower = String(url).toLowerCase();
  if (lower.includes('.png')) return 'image/png';
  if (lower.includes('.webp')) return 'image/webp';
  return 'image/jpeg';
};

/** Gemini Omni wants image bytes, not a remote URL. */
async function inlineGeminiImages(body, fetchImpl) {
  const input = [];
  for (const part of body.input || []) {
    if (part.type !== 'image' || !part.source_url) { input.push(part); continue; }
    const response = await fetchImpl(part.source_url, {signal: AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error(`Could not read the reference image (${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    input.push({type: 'image', data: bytes.toString('base64'), mime_type: response.headers?.get?.('content-type') || mimeFor(part.source_url)});
  }
  return {...body, input};
}

export function describeGeneration(text, engines = readEngines()) {
  const raw = String(text || '').trim();
  const mode = /avatar|lip-?sync/i.test(raw) ? 'avatar' : /image-to-video|from (this |an |the )?image/i.test(raw) ? 'image' : 'text';
  const project = raw.match(/\bin ([a-z0-9-]{1,48})\b/)?.[1];
  const imageUrl = raw.match(/https?:\/\/\S+\.(?:jpg|jpeg|png|webp)/i)?.[0];
  const audioUrl = raw.match(/https?:\/\/\S+\.(?:mp3|wav|m4a)/i)?.[0];
  const prompt = raw
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\bin [a-z0-9-]{1,48}\b/g, '')
    .replace(/^(please\s+|alo[, ]+)?(generate|text-to-video|image-to-video|lip-?sync|avatar video|make an ai (?:video|clip))\b[:,]?\s*/i, '')
    .replace(/^[:\s-]+/, '')
    .trim() || 'a short vertical video';
  const provider = engines.selected;
  const account = providerById(provider);
  if (!account) return {submit: false, text: 'Pick a video engine in Settings.'};
  const creds = credentials(provider, engines);
  let model = creds.model;
  const chosen = modelById(provider, model);
  if (!chosen || !chosen.modes.includes(mode)) {
    const alt = modelsFor(provider).find(item => item.modes.includes(mode));
    if (!alt) {
      const job = mode === 'avatar' ? 'avatar or lip-sync' : mode === 'image' ? 'image-to-video' : 'text-to-video';
      return {submit: false, text: `${account.label} does not offer ${job}. Pick another engine in Settings.`};
    }
    model = alt.id;
  }
  let planned;
  try { planned = buildRequest({provider, model, mode, prompt, imageUrl, audioUrl}); }
  catch (error) { return {submit: false, text: error.message}; }
  const hasKey = provider === 'higgsfield' ? Boolean(creds.keyId && creds.secret) : Boolean(creds.key);
  const price = `${planned.model.label} (${planned.model.priceLabel})`;
  const note = account.note ? ` ${account.note}` : '';
  if (!hasKey) return {submit: false, text: `Add your ${account.label} key in Settings.${note} Alo would use ${price}.`};
  if (!project) return {submit: false, text: `Using ${account.label} · ${price}.${note} Name the project too, for example "in my-video", and I will generate it.`};
  return {submit: true, project, provider, model, mode, prompt, imageUrl, audioUrl, text: `Using ${account.label} · ${price}.${note}`};
}

export async function submitGeneration(input, {fetchImpl = fetch, engines = readEngines(), rootDir = root} = {}) {
  const {provider, planned} = planGeneration(input, engines);
  const creds = credentials(provider, engines);
  const headers = headersFor(provider, creds);
  const body = provider === 'gemini' ? await inlineGeminiImages(planned.body, fetchImpl) : planned.body;
  const response = await fetchImpl(planned.url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || (payload.code && payload.code !== 200)) {
    const message = payload.detail || payload.error || payload.msg || payload.message || `${providerById(provider).label} answered ${response.status}.`;
    throw new Error(typeof message === 'string' ? message : JSON.stringify(message));
  }
  const id = payload.request_id || payload.data?.taskId || payload.id || `job-${Date.now()}`;
  const record = {
    id,
    provider,
    model: planned.model.id,
    label: planned.model.label,
    priceLabel: planned.model.priceLabel,
    prompt: planned.body.prompt || planned.body.input?.find?.(part => part.type === 'text')?.text || input.prompt,
    status: payload.status || payload.data?.state || payload.data?.status || 'queued',
    statusUrl: payload.status_url || null,
    videoUrl: videoUrlFrom(payload),
  };
  if (input.project && /^[a-z0-9-]+$/.test(input.project)) {
    const dir = join(rootDir, 'projects', input.project, 'generated');
    mkdirSync(dir, {recursive: true});
    let file = null;
    if (record.videoUrl) {
      file = join(dir, `${id}.mp4`);
      const download = await fetchImpl(record.videoUrl, {signal: AbortSignal.timeout(60000)});
      if (download.ok && download.body) await pipeline(Readable.fromWeb(download.body), createWriteStream(file));
    }
    writeFileSync(join(dir, `${id}.json`), JSON.stringify({...record, file}, null, 2) + '\n');
    record.saved = `projects/${input.project}/generated/${id}.json`;
    if (input.watch && !record.videoUrl) watchGeneration(record, {headers, fetchImpl, rootDir, project: input.project});
  }
  return record;
}

/** Keep asking until the clip is ready, then save the mp4 beside the job file. */
export function watchGeneration(record, {headers, fetchImpl = fetch, rootDir = root, project} = {}) {
  const url = record.statusUrl
    || (record.provider === 'kie' ? `https://api.kie.ai/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(record.id)}` : null)
    || (record.provider === 'muapi' ? `https://api.muapi.ai/api/v1/predictions/${encodeURIComponent(record.id)}/result` : null);
  if (!url || !project || record.videoUrl || !/^[a-z0-9-]+$/.test(project)) return;
  const run = async () => {
    const dir = join(rootDir, 'projects', project, 'generated');
    const meta = join(dir, `${record.id}.json`);
    for (let attempt = 0; attempt < 36; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 5000));
      try {
        const response = await fetchImpl(url, {headers, signal: AbortSignal.timeout(20000)});
        const payload = await response.json().catch(() => ({}));
        const status = payload.status || payload.data?.state || payload.data?.status || record.status;
        const videoUrl = videoUrlFrom(payload);
        if (status === 'failed' || status === 'fail' || status === 'cancelled') {
          writeFileSync(meta, JSON.stringify({...record, status, error: payload.error || payload.msg || 'The video failed.'}, null, 2) + '\n');
          return;
        }
        if (!videoUrl) continue;
        const file = join(dir, `${record.id}.mp4`);
        const download = await fetchImpl(videoUrl, {signal: AbortSignal.timeout(60000)});
        if (download.ok && download.body) await pipeline(Readable.fromWeb(download.body), createWriteStream(file));
        writeFileSync(meta, JSON.stringify({...record, status: 'completed', videoUrl, file}, null, 2) + '\n');
        return;
      } catch { /* the next check tries again */ }
    }
  };
  run();
}
