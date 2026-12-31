// /api/arve/* — the product API. The upstream server delegates any path under
// this prefix here and otherwise stays the contentskills server.
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {root} from '../../pipeline/tools.mjs';
import {applyRuntimePath, bundledBinaries} from '../runtime/binaries.mjs';
import {HIGGSFIELD_MODELS, generationRequest, probeHiggsfield} from '../engines/higgsfield.mjs';
import {publicCatalog} from '../engines/catalog.mjs';
import {describeGeneration, submitGeneration, testKey} from '../engines/generate.mjs';
import {publicEngines, readEngines, writeEngines} from '../engines/user-keys.mjs';
import {commandExists} from '../providers/cli.mjs';
import {QUEUE_MESSAGE} from '../providers/edit.mjs';
import {helpReply} from './help.mjs';
import {checks} from '../../pipeline/doctor.mjs';
import {learnStyle} from '../../pipeline/learn-style.mjs';
import {allProviders, completeWith, describeProvider, findProvider, probeProvider} from '../providers/index.mjs';
import {publicSettings, readSettings, writeSettings} from '../providers/store.mjs';
import {setupState, startSetup} from './setup-job.mjs';
import {spawn} from 'node:child_process';
import {applyUpdate, checkUpdate, localStamp} from '../../pipeline/update.mjs';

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
    publisher: 'Transformaiton',
    publisherUrl: 'https://transformaiton.net',
    license: 'AGPL-3.0-only',
    notice: 'ARVE is the Advertise Robot Video Editor. Alo is the editor in the app. See https://transformaiton.net',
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

function enginesNow() {
  const engines = readEngines();
  const old = readSettings().higgsfield || {};
  if (!engines.higgsfield.keyId && old.keyId && old.secret) {
    engines.higgsfield = {...engines.higgsfield, keyId: old.keyId, secret: old.secret, model: engines.higgsfield.model || old.model};
  }
  return engines;
}

function enginesView(engines = enginesNow()) {
  const {selected, ...accounts} = publicEngines(engines);
  return {...publicCatalog(), selected, accounts};
}

const GENERATION = /^(please\s+|alo[, ]+)?(generate|text-to-video|image-to-video|lip-?sync|avatar video|make an ai (?:video|clip))\b/i;

export async function handleArveApi(req, res, path) {
  try {
    if (req.method === 'GET' && path === '/api/arve/bootstrap') {
      const settings = readSettings();
      const selected = findProvider(settings.provider);
      const cliReady = Boolean(selected && selected.kind === 'cli' && commandExists(selected.command()));
      return send(res, 200, {
        product: {...product, version: pkg.version, commit: localStamp().head},
        settings: publicSettings(settings),
        edit: {mode: cliReady ? 'cli' : 'queue', message: QUEUE_MESSAGE},
        providers: allProviders().map(provider => describeProvider(provider, settings)),
        higgsfield: {models: HIGGSFIELD_MODELS, ...publicEngines(enginesNow()).higgsfield},
        engines: enginesView(),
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
      const efforts = {...(current.efforts || {})};
      if (body.efforts && typeof body.efforts === 'object') {
        for (const [id, value] of Object.entries(body.efforts)) if (typeof value === 'string' && value.trim()) efforts[id] = value.trim();
      }
      const provider = typeof body.provider === 'string' && findProvider(body.provider) ? body.provider : current.provider;
      const next = writeSettings({
        ...current,
        provider,
        keys,
        models,
        efforts,
        higgsfield,
        onboarded: body.onboarded === undefined ? current.onboarded : Boolean(body.onboarded),
        tourHomeDone: body.tourHomeDone === undefined ? current.tourHomeDone : Boolean(body.tourHomeDone),
        tourReviewDone: body.tourReviewDone === undefined ? current.tourReviewDone : Boolean(body.tourReviewDone),
        tourStoryboardDone: body.tourStoryboardDone === undefined ? current.tourStoryboardDone : Boolean(body.tourStoryboardDone),
      });
      return send(res, 200, {settings: publicSettings(next), providers: allProviders().map(item => describeProvider(item, next))});
    }
    if (req.method === 'POST' && path === '/api/arve/providers/test') {
      const body = await readJson(req, 20000);
      const id = body.id || readSettings().provider;
      return send(res, 200, {id, ...(await probeProvider(id))});
    }
    if (req.method === 'GET' && path === '/api/arve/tools') {
      const sizes = {
        ffmpeg: 'uses the copy already on this computer',
        'voice environment': 'about 400 MB',
        'effects environment': 'about 250 MB',
        'transcribe environment': 'about 500 MB',
        'voice model': 'about 380 MB',
        'headless browser': 'about 150 MB',
        'npm packages': 'the editor’s own files',
        uv: 'a small installer',
        node: 'Node 22',
        git: 'already used to download ARVE',
        'git-lfs': 'video files',
      };
      const editing = new Set(['ffmpeg', 'voice environment', 'effects environment', 'transcribe environment', 'voice model', 'headless browser']);
      const lines = checks().filter(line => editing.has(line.name)).map(line => ({...line, size: sizes[line.name] || ''}));
      return send(res, 200, {lines, ready: lines.every(line => line.ok)});
    }
    if (req.method === 'GET' && path === '/api/arve/styles') {
      const dir = join(root, 'style', 'learned');
      if (!existsSync(dir)) return send(res, 200, {styles: []});
      const styles = readdirSync(dir).map(id => {
        try { return JSON.parse(readFileSync(join(dir, id, 'style.json'), 'utf8')); } catch { return null; }
      }).filter(Boolean);
      return send(res, 200, {styles});
    }
    if (req.method === 'POST' && path === '/api/arve/styles') {
      const body = await readJson(req);
      try { return send(res, 200, learnStyle({url: body.url, name: body.name})); }
      catch (error) { return send(res, 400, {error: error.message}); }
    }
    if (req.method === 'POST' && path === '/api/arve/chat') {
      if (chatBusy) return send(res, 409, {error: 'Alo is still answering the previous message.'});
      const body = await readJson(req);
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const last = [...messages].reverse().find(message => message?.role === 'user' && String(message.content || '').trim());
      if (!last) return send(res, 400, {error: 'Type a message first.'});
      if (GENERATION.test(String(last.content).trim())) {
        if (chatBusy) return send(res, 409, {error: 'Alo is still answering the previous message.'});
        chatBusy = true;
        try {
          const engines = enginesNow();
          const plan = describeGeneration(last.content, engines);
          if (!plan.submit) return send(res, 200, {text: plan.text, provider: 'alo'});
          const record = await submitGeneration({...plan, watch: true}, {engines});
          const where = record.saved ? ` Saved in ${record.saved}. It shows under Finished videos when the file is ready.` : '';
          return send(res, 200, {text: `${plan.text}${where}`, provider: plan.provider, saved: record.saved || null});
        } catch (error) {
          return send(res, 200, {text: error.message, provider: 'alo'});
        } finally { chatBusy = false; }
      }
      const known = helpReply(last.content);
      if (known) return send(res, 200, {text: known, provider: 'alo'});
      const settings = readSettings();
      const id = body.provider || settings.provider;
      const provider = findProvider(id);
      if (!provider || (provider.kind === 'cli' && !commandExists(provider.command()))) {
        return send(res, 200, {text: 'Alo can answer how-to questions from here. Press Import video on the home page to add a video. A connected coding tool is not required for that.'});
      }
      chatBusy = true;
      try {
        const result = await Promise.race([
          completeWith(id, messages, settings),
          new Promise((_, reject) => setTimeout(() => reject(new Error('The AI tool did not answer within 20 seconds.')), 20000)),
        ]);
        return send(res, 200, result);
      } catch (error) {
        return send(res, 200, {text: `Alo could not reach the AI tool (${error.message}). Press Import video on the home page to add a video.`});
      } finally { chatBusy = false; }
    }
    if (req.method === 'POST' && path === '/api/arve/engines') {
      const body = await readJson(req);
      const next = writeEngines(body);
      const view = enginesView(next);
      return send(res, 200, {selected: view.selected, accounts: view.accounts});
    }
    if (req.method === 'POST' && path === '/api/arve/engines/test') {
      const body = await readJson(req);
      const provider = body.provider || enginesNow().selected;
      return send(res, 200, await testKey(provider, {engines: enginesNow()}));
    }
    if (req.method === 'POST' && path === '/api/arve/engines/generate') {
      const body = await readJson(req, 20000);
      const engines = enginesNow();
      const provider = body.provider || engines.selected;
      const project = /^[a-z0-9-]{1,48}$/.test(String(body.project || ''))
        ? String(body.project)
        : String(body.prompt || 'clip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'clip';
      try {
        const record = await submitGeneration({
          provider,
          model: body.model,
          mode: body.mode || 'text',
          prompt: body.prompt,
          imageUrl: body.imageUrl,
          imageUrls: body.imageUrls,
          audioUrl: body.audioUrl,
          project,
          watch: true,
        }, {engines});
        return send(res, 200, {sent: true, project, ...record});
      } catch (error) {
        return send(res, 400, {sent: false, error: error.message});
      }
    }
    if (req.method === 'POST' && path === '/api/arve/engines/higgsfield/test') {
      const field = enginesNow().higgsfield;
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
      const child = spawn(process.execPath, [join(root, 'pipeline', 'update.mjs'), '--apply', '--restart'], {windowsHide: true,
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
