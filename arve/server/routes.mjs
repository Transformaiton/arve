// /api/arve/* — the product API. The upstream server delegates any path under
// this prefix here and otherwise stays the contentskills server.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {root} from '../../pipeline/tools.mjs';
import {applyRuntimePath, bundledBinaries} from '../runtime/binaries.mjs';
import {HIGGSFIELD_MODELS, generationRequest, probeHiggsfield} from '../engines/higgsfield.mjs';
import {commandExists} from '../providers/cli.mjs';
import {QUEUE_MESSAGE} from '../providers/edit.mjs';
import {allProviders, completeWith, describeProvider, findProvider, probeProvider} from '../providers/index.mjs';
import {publicSettings, readSettings, writeSettings} from '../providers/store.mjs';
import {setupState, startSetup} from './setup-job.mjs';
import {spawn} from 'node:child_process';
import {applyUpdate, checkUpdate} from '../../pipeline/update.mjs';

const product = JSON.parse(readFileSync(join(root, 'arve', 'product.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const send = (res, code, body) => {
  res.writeHead(code, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store'});
  res.end(JSON.stringify(body));
};

function readJson(req, limit = 200000) {
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', chunk => {
      text += chunk;
      if (text.length > limit) { reject(new Error('Request too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(text ? JSON.parse(text) : {}); }
      catch { reject(new Error('Expected JSON.')); }
    });
    req.on('error', reject);
  });
}

function credits() {
  return {
    product: product.name,
    fullName: product.fullName,
    publisher: product.publisher,
    publisherUrl: product.publisherUrl,
    upstream: product.upstream,
    license: 'AGPL-3.0-only',
    notice: 'ARVE is a fork of contentskills by Blotato. The upstream project stays credited here and in NOTICE. The ARVE name and the robot mascot are the fork’s.',
  };
}

function tools() {
  const bins = bundledBinaries();
  return {
    ffmpeg: commandExists('ffmpeg') || Boolean(bins.ffmpeg),
    ffmpegBundled: Boolean(bins.ffmpeg),
    ffprobeBundled: Boolean(bins.ffprobe),
    setup: setupState(),
  };
}

let chatBusy = false;

export async function handleArveApi(req, res, path) {
  try {
    if (req.method === 'GET' && path === '/api/arve/bootstrap') {
      const settings = readSettings();
      const selected = findProvider(settings.provider);
      const cliReady = Boolean(selected && selected.kind === 'cli' && commandExists(selected.command()));
      return send(res, 200, {
        product: {...product, version: pkg.version},
        settings: publicSettings(settings),
        edit: {mode: cliReady ? 'cli' : 'queue', message: QUEUE_MESSAGE},
        providers: allProviders().map(provider => describeProvider(provider, settings)),
        higgsfield: {models: HIGGSFIELD_MODELS, ...publicSettings(settings).higgsfield},
        tools: tools(),
        credits: credits(),
        desktop: process.env.ARVE_DESKTOP === '1',
      });
    }
    if (req.method === 'GET' && path === '/api/arve/credits') return send(res, 200, credits());
    if (req.method === 'GET' && path === '/api/arve/setup') return send(res, 200, setupState());
    if (req.method === 'POST' && path === '/api/arve/setup') {
      applyRuntimePath();
      return send(res, 202, startSetup());
    }
    if (req.method === 'POST' && path === '/api/arve/settings') {
      const body = await readJson(req);
      const current = readSettings();
      const keys = {...current.keys};
      if (body.keys && typeof body.keys === 'object') {
        for (const id of ['anthropic-api', 'openai-api', 'xai-api']) {
          if (typeof body.keys[id] === 'string' && body.keys[id] && body.keys[id] !== '••••') keys[id] = body.keys[id].trim();
        }
      }
      const higgsfield = {...current.higgsfield};
      if (body.higgsfield && typeof body.higgsfield === 'object') {
        if (typeof body.higgsfield.keyId === 'string' && body.higgsfield.keyId && body.higgsfield.keyId !== '••••') higgsfield.keyId = body.higgsfield.keyId.trim();
        if (typeof body.higgsfield.secret === 'string' && body.higgsfield.secret && body.higgsfield.secret !== '••••') higgsfield.secret = body.higgsfield.secret.trim();
        if (typeof body.higgsfield.model === 'string' && body.higgsfield.model.trim()) higgsfield.model = body.higgsfield.model.trim();
      }
      const models = {...current.models};
      if (body.models && typeof body.models === 'object') {
        for (const [id, value] of Object.entries(body.models)) if (typeof value === 'string' && value.trim()) models[id] = value.trim();
      }
      const provider = typeof body.provider === 'string' && findProvider(body.provider) ? body.provider : current.provider;
      const next = writeSettings({
        ...current,
        provider,
        keys,
        models,
        higgsfield,
        onboarded: body.onboarded === undefined ? current.onboarded : Boolean(body.onboarded),
      });
      return send(res, 200, {settings: publicSettings(next), providers: allProviders().map(item => describeProvider(item, next))});
    }
    if (req.method === 'POST' && path === '/api/arve/providers/test') {
      const body = await readJson(req, 20000);
      const id = body.id || readSettings().provider;
      return send(res, 200, {id, ...(await probeProvider(id))});
    }
    if (req.method === 'POST' && path === '/api/arve/chat') {
      if (chatBusy) return send(res, 409, {error: 'Arve is still answering the previous message.'});
      const body = await readJson(req);
      const messages = Array.isArray(body.messages) ? body.messages : [];
      if (!messages.some(message => message?.role === 'user' && String(message.content || '').trim())) return send(res, 400, {error: 'Type a message first.'});
      const settings = readSettings();
      const id = body.provider || settings.provider;
      chatBusy = true;
      try {
        const result = await completeWith(id, messages, settings);
        return send(res, 200, result);
      } finally { chatBusy = false; }
    }
    if (req.method === 'POST' && path === '/api/arve/engines/higgsfield/test') {
      const field = readSettings().higgsfield;
      return send(res, 200, await probeHiggsfield(field));
    }
    if (req.method === 'GET' && path === '/api/arve/update') {
      if (process.env.ARVE_DESKTOP === '1') return send(res, 200, {mode: 'electron', detail: 'This installed app updates from GitHub Releases. Use Update now.'});
      return send(res, 200, {mode: 'git', ...checkUpdate()});
    }
    if (req.method === 'POST' && path === '/api/arve/update') {
      if (process.env.ARVE_DESKTOP === '1') return send(res, 409, {error: 'This installed app updates from GitHub Releases. Use Update now.'});
      const body = await readJson(req);
      if (body.restart === false) return send(res, 200, applyUpdate());
      const port = String(process.env.PORT || process.env.ARVE_UPDATE_PORT || 4600);
      const child = spawn(process.execPath, [join(root, 'pipeline', 'update.mjs'), '--apply', '--restart'], {
        cwd: root,
        detached: true,
        stdio: 'ignore',
        env: {...process.env, ARVE_UPDATE_PORT: port, ARVE_DASHBOARD_PID: String(process.pid)},
      });
      child.unref();
      return send(res, 202, {started: true, detail: 'Updating. The dashboard restarts when it finishes.'});
    }
    if (req.method === 'POST' && path === '/api/arve/engines/higgsfield') {
      const body = await readJson(req, 20000);
      const field = readSettings().higgsfield;
      const planned = generationRequest({model: body.model || field.model, prompt: body.prompt, aspectRatio: body.aspectRatio || '9:16'});
      return send(res, 200, {
        sent: false,
        message: 'Higgsfield generation is connected but not sent in this version, so it cannot spend your balance. The request ARVE would POST is below.',
        request: planned,
        docs: 'https://docs.higgsfield.ai/docs/models/seedance-2-5/text-to-video',
      });
    }
    return send(res, 404, {error: 'Not found'});
  } catch (error) {
    if (!res.headersSent) send(res, 400, {error: error.message || String(error)});
  }
}
