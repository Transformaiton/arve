// ARVE's guide, chat and settings. Injected into every page the editor serves.
// The page is plain HTML from the contentskills server; this file is the product.

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'disabled') el.disabled = Boolean(value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
};

const state = {data: null, step: 0, chat: [], sending: false};

function paintBrand() {
  document.querySelectorAll('a.brand').forEach(anchor => {
    if (anchor.dataset.arve) return;
    anchor.dataset.arve = '1';
    anchor.replaceChildren(
      h('img', {class: 'arve-mark', alt: '', src: '/arve/branding/icon-64.png'}),
      h('span', {}, 'AdvertiseRobot'),
      h('b', {class: 'arve-word'}, 'ARVE'),
    );
  });
  document.querySelectorAll('img.blotato-logo, img[alt="Blotato"]').forEach(img => {
    img.src = '/arve/branding/icon-64.png';
    img.alt = 'ARVE';
    img.classList.remove('blotato-logo');
  });
  if (!document.querySelector('a.brand') && !document.getElementById('arve-corner')) {
    document.body.append(h('a', {id: 'arve-corner', class: 'arve-corner', href: '/dashboard/'},
      h('img', {alt: '', src: '/arve/branding/icon-32.png'}), 'ARVE'));
  }
  const raw = document.title.replace(/^ARVE — /, '').replace(/\s*·\s*ARVE/g, '').trim();
  document.title = raw && raw !== 'ARVE' ? `ARVE — ${raw}` : 'ARVE';
}

function selected() {
  const id = state.data?.settings?.provider;
  return state.data?.providers?.find(provider => provider.id === id) || state.data?.providers?.[0];
}

async function save(patch) {
  const response = await fetch('/api/arve/settings', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(patch)});
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Could not save settings.');
  state.data.settings = body.settings;
  state.data.providers = body.providers;
  state.data.higgsfield = {...state.data.higgsfield, ...body.settings.higgsfield};
  return body;
}

function choiceList() {
  return h('div', {class: 'arve-choices'}, ...state.data.providers.map(provider => h('button', {
    type: 'button',
    class: `arve-choice${provider.id === state.data.settings.provider ? ' on' : ''}`,
    onclick: async () => { await save({provider: provider.id}); redraw(); },
  }, h('b', {}, provider.label), h('small', {}, provider.detail))));
}

function keyFields() {
  const provider = selected();
  if (!provider || provider.kind !== 'api') return null;
  const existing = state.data.settings.keys?.[provider.id];
  return h('label', {class: 'arve-field'}, `${provider.label} ${existing?.set ? `(saved ····${existing.last4})` : ''}`,
    h('input', {type: 'password', autocomplete: 'off', placeholder: existing?.set ? 'Leave blank to keep the saved key' : 'Paste the API key', 'data-key': provider.id}));
}

function modelField() {
  const provider = selected();
  if (!provider || provider.kind !== 'api') return null;
  return h('label', {class: 'arve-field'}, 'Model',
    h('input', {type: 'text', value: provider.model || '', 'data-model': provider.id, spellcheck: 'false'}));
}

async function collectAndSave(root, extra = {}) {
  const keys = {}, models = {};
  root.querySelectorAll('[data-key]').forEach(input => { if (input.value.trim()) keys[input.dataset.key] = input.value.trim(); });
  root.querySelectorAll('[data-model]').forEach(input => { if (input.value.trim()) models[input.dataset.model] = input.value.trim(); });
  const higgsfield = {};
  const keyId = root.querySelector('[data-hf="keyId"]');
  const secret = root.querySelector('[data-hf="secret"]');
  const model = root.querySelector('[data-hf="model"]');
  if (keyId?.value.trim()) higgsfield.keyId = keyId.value.trim();
  if (secret?.value.trim()) higgsfield.secret = secret.value.trim();
  if (model?.value.trim()) higgsfield.model = model.value.trim();
  await save({keys, models, higgsfield, ...extra});
}

function higgsfieldFields() {
  const field = state.data.higgsfield || {};
  return h('div', {},
    h('p', {}, 'Higgsfield uses your own key from console.higgsfield.ai. Seedance is wired up and does not spend credit until generation is turned on.'),
    h('label', {class: 'arve-field'}, `Key id ${field.set ? `(saved ····${field.keyIdLast4})` : ''}`,
      h('input', {type: 'text', 'data-hf': 'keyId', autocomplete: 'off', spellcheck: 'false'})),
    h('label', {class: 'arve-field'}, 'Secret',
      h('input', {type: 'password', 'data-hf': 'secret', autocomplete: 'off'})),
    h('label', {class: 'arve-field'}, 'Model id',
      h('input', {type: 'text', 'data-hf': 'model', value: field.model || 'bytedance/seedance-2.5/text-to-video', spellcheck: 'false'})),
  );
}

const STEPS = [
  {
    title: "I'm Arve.",
    body: () => h('div', {},
      h('img', {class: 'arve-hero-logo', alt: 'Arve', src: '/arve/branding/icon-256.png'}),
      h('h2', {}, "I'm Arve."),
      h('p', {}, 'I edit short videos with you. ARVE is free for AdvertiseRobot.com members, and the source stays public.'),
      h('p', {}, 'Your videos stay on this computer. On the review page, park the playhead and add a look, effect or caption from the library on the right.'),
    ),
  },
  {
    title: 'Connect your AI',
    body: () => h('div', {},
      h('h2', {}, 'Connect your AI'),
      h('p', {}, 'Use the subscription you already pay for, through its CLI signed in on this computer. An API key works as a fallback for chat. A ChatGPT or Claude website login does not give an app like me access, so there is no “Log in with ChatGPT” button.'),
      choiceList(),
      keyFields(),
      modelField(),
      h('div', {class: 'arve-row'},
        h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => installCli('codex-cli')}, 'Install Codex'),
        h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => installCli('grok-cli')}, 'How Grok connects'),
      ),
      h('p', {class: 'arve-status', id: 'arve-test-status'}),
    ),
  },
  {
    title: 'Import a video',
    body: () => h('div', {},
      h('h2', {}, 'Import a video'),
        h('p', {}, 'Your videos are the files in your Videos folder. Import copies a file into Videos/ARVE. You can add more folders on Your videos.'),
        h('p', {}, h('a', {href: '/dashboard/studio.html'}, 'Open your videos')),
    ),
  },
  {
    title: 'Make an edit',
    body: () => h('div', {},
      h('h2', {}, 'Make an edit'),
        h('p', {}, 'Pick a style and press Edit it for me. The connected AI cuts and builds the video. After that, fine-tune on the review page: split, add, or remove a layer, then render.'),
    ),
  },
  {
    title: 'Editing tools',
    body: () => {
      const setup = state.data.tools?.setup;
      return h('div', {},
        h('h2', {}, 'Editing tools'),
        h('p', {}, state.data.tools?.ffmpegBundled
          ? 'ffmpeg is already in the app. Voice, transcription and the effects engines are a one-time download of about 2 GB.'
          : 'ffmpeg needs to be on PATH for a dev checkout. Voice, transcription and the effects engines are a one-time download of about 2 GB.'),
        h('button', {type: 'button', class: 'arve-btn', id: 'arve-setup', onclick: installTools}, setup?.running ? 'Installing…' : 'Install editing tools'),
        h('pre', {class: 'arve-status', id: 'arve-setup-log'}, setup?.log?.slice(-8).join('\n') || ''),
      );
    },
  },
];

async function pickVideo() {
  const input = document.getElementById('arve-video-path');
  let path = null;
  try { path = await window.arveDesktop?.pickVideo?.(); } catch { /* browser preview has no picker */ }
  if (path && input) input.value = path;
  else if (input && !input.value) input.focus();
}

async function installTools() {
  const button = document.getElementById('arve-setup');
  const status = document.getElementById('arve-setup-log');
  if (button) button.disabled = true;
  await fetch('/api/arve/setup', {method: 'POST'});
  if (state.setupTimer) clearInterval(state.setupTimer);
  state.setupTimer = setInterval(async () => {
    const job = await (await fetch('/api/arve/setup')).json();
    const lines = (job.log || []).slice(-8).join('\n');
    if (status) status.textContent = lines || (job.running ? 'Working…' : '');
    if (!job.running) {
      clearInterval(state.setupTimer);
      if (button) button.disabled = false;
      if (status && job.code === 0) status.textContent = 'Editing tools are installed.';
      else if (status && !lines) status.textContent = 'Setup stopped. You can run it again.';
    }
  }, 1500);
}

async function installCli(id) {
  const status = document.getElementById('arve-test-status');
  if (status) status.textContent = 'Starting…';
  const response = await fetch('/api/arve/providers/install', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id})});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { if (status) status.textContent = body.error || 'Could not start.'; return; }
  if (body.detail && !body.running) { if (status) status.textContent = body.detail; return; }
  const timer = setInterval(async () => {
    const job = await (await fetch('/api/arve/jobs?id=install')).json();
    if (status) status.textContent = (job.log || []).slice(-3).join(' · ') || 'Installing…';
    if (!job.running) {
      clearInterval(timer);
      if (status) status.textContent = job.code === 0 ? 'Installed. Sign in once if it asks, then press Next.' : ((job.log || []).at(-1) || 'Install stopped.');
    }
  }, 1000);
}

function openLayer(className, ...nodes) {
  document.getElementById('arve-layer')?.remove();
  const layer = h('div', {id: 'arve-layer', class: className}, ...nodes);
  document.body.append(layer);
  return layer;
}

function closeLayer() { document.getElementById('arve-layer')?.remove(); }

function redraw() {
  if (document.getElementById('arve-onboarding')) showOnboarding();
  else if (document.getElementById('arve-settings')) showSettings();
}

function showOnboarding() {
  const step = STEPS[state.step];
  const panel = h('div', {class: 'arve-dialog', id: 'arve-onboarding'},
    h('div', {class: 'arve-steps'}, ...STEPS.map((_, index) => h('i', {class: index <= state.step ? 'on' : ''}))),
    h('div', {class: 'body'}, step.body()),
    h('div', {class: 'arve-row'},
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: async () => { await save({onboarded: true}); closeLayer(); }}, 'Skip'),
      state.step ? h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => { state.step -= 1; showOnboarding(); }}, 'Back') : null,
      h('button', {type: 'button', class: 'arve-btn', onclick: onNext}, state.step === STEPS.length - 1 ? 'Start editing' : 'Next'),
    ),
  );
  openLayer('arve-backdrop', panel);
}

async function onNext() {
  const root = document.getElementById('arve-onboarding');
  if (state.step === 1 && root) {
    const status = document.getElementById('arve-test-status');
    try {
      await collectAndSave(root);
      const probe = await (await fetch('/api/arve/providers/test', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id: state.data.settings.provider})})).json();
      if (status) status.textContent = probe.detail;
      if (!probe.ok) { if (status) status.textContent = `${probe.detail} You can skip and connect this later.`; return; }
    } catch (error) { if (status) status.textContent = error.message; return; }
  }
  if (state.step === 2) {
    const path = document.getElementById('arve-video-path')?.value.trim();
    if (path) state.pendingVideo = path;
  }
  if (state.step === STEPS.length - 1) {
    await save({onboarded: true});
    closeLayer();
    if (state.pendingVideo) openChat(`Edit this video: ${state.pendingVideo}`);
    return;
  }
  state.step += 1;
  showOnboarding();
}

function showSettings() {
  const provider = selected();
  const panel = h('div', {class: 'arve-dialog', id: 'arve-settings'},
    h('header', {}, h('img', {alt: '', src: '/arve/branding/icon-64.png'}), h('b', {}, 'Settings'), h('span', {class: 'arve-grow'}), h('button', {class: 'arve-x', type: 'button', onclick: closeLayer, 'aria-label': 'Close'}, '×')),
    h('div', {class: 'body'},
      h('h2', {}, 'Your AI'),
      h('p', {}, 'CLI connections use the subscription login on this computer and can edit. API keys are chat only.'),
      choiceList(),
      keyFields(),
      modelField(),
      provider ? h('p', {class: 'arve-muted'}, provider.login) : null,
      h('p', {class: 'arve-status', id: 'arve-test-status'}),
      h('h2', {}, 'Higgsfield'),
      higgsfieldFields(),
      h('p', {class: 'arve-status', id: 'arve-hf-status'}),
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: showCredits}, 'Credits'),
    ),
    h('div', {class: 'arve-row'},
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: testConnection}, 'Test connection'),
      h('button', {type: 'button', class: 'arve-btn', onclick: saveSettings}, 'Save'),
    ),
  );
  openLayer('arve-backdrop', panel);
}

async function saveSettings() {
  const root = document.getElementById('arve-settings');
  const status = document.getElementById('arve-test-status');
  try {
    await collectAndSave(root);
    showSettings();
    const saved = document.getElementById('arve-test-status');
    if (saved) saved.textContent = 'Saved.';
  } catch (error) { if (status) status.textContent = error.message; }
}

async function testConnection() {
  const root = document.getElementById('arve-settings');
  const status = document.getElementById('arve-test-status');
  const hf = document.getElementById('arve-hf-status');
  try {
    await collectAndSave(root);
    const probe = await (await fetch('/api/arve/providers/test', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id: state.data.settings.provider})})).json();
    if (status) status.textContent = probe.detail;
    const field = await (await fetch('/api/arve/engines/higgsfield/test', {method: 'POST'})).json();
    if (hf) hf.textContent = field.detail;
  } catch (error) { if (status) status.textContent = error.message; }
}

function showCredits() {
  const info = state.data.credits;
  openLayer('arve-backdrop', h('div', {class: 'arve-dialog'},
    h('header', {}, h('img', {alt: '', src: '/arve/branding/icon-64.png'}), h('b', {}, 'Credits'), h('span', {class: 'arve-grow'}), h('button', {class: 'arve-x', type: 'button', onclick: showSettings, 'aria-label': 'Back'}, '×')),
    h('div', {class: 'body'},
      h('h2', {}, info.product),
      h('p', {}, info.notice),
      h('p', {}, `License ${info.license}. ${info.publisher}: `, h('a', {href: info.publisherUrl, target: '_blank', rel: 'noreferrer'}, info.publisherUrl)),
    ),
    h('div', {class: 'arve-row'}, h('button', {type: 'button', class: 'arve-btn', onclick: showSettings}, 'Back')),
  ));
}

function renderChat() {
  const log = document.getElementById('arve-log');
  if (!log) return;
  log.replaceChildren(...state.chat.map(message => h('div', {class: `arve-bubble ${message.role === 'user' ? 'user' : 'assistant'}`}, message.content)));
  log.scrollTop = log.scrollHeight;
}

function openChat(seed) {
  const provider = selected();
  const note = provider?.edits
    ? `${provider.label} can edit this project.`
    : `${provider?.label || 'No AI'} is connected for chat. It cannot edit files.`;
  openLayer('arve-layer', h('aside', {class: 'arve-drawer', id: 'arve-chat'},
    h('header', {}, h('img', {alt: '', src: '/arve/branding/icon-64.png'}),
      h('div', {}, h('b', {}, 'Ask Arve'), h('span', {}, note)),
      h('span', {class: 'arve-grow'}),
      h('button', {class: 'arve-x', type: 'button', onclick: closeLayer, 'aria-label': 'Close'}, '×')),
    h('div', {class: 'arve-log', id: 'arve-log'}),
    h('form', {class: 'arve-compose', onsubmit: onSend},
      h('textarea', {id: 'arve-input', placeholder: 'Edit the hook, or ask how a theme works', required: true}),
      h('button', {class: 'arve-btn', type: 'submit', id: 'arve-send'}, 'Send')),
  ));
  renderChat();
  if (seed) document.getElementById('arve-input').value = seed;
  document.getElementById('arve-input').focus();
}

async function onSend(event) {
  event.preventDefault();
  const input = document.getElementById('arve-input');
  const text = input.value.trim();
  if (!text || state.sending) return;
  input.value = '';
  state.chat.push({role: 'user', content: text});
  state.sending = true;
  const button = document.getElementById('arve-send');
  if (button) button.disabled = true;
  state.chat.push({role: 'assistant', content: 'Working on it…'});
  renderChat();
  const review = window.__review;
  const sel = review?.state?.sel;
  const context = sel && Number.isFinite(sel.start)
    ? `The selected part of the video is ${sel.start.toFixed(2)}s to ${sel.end.toFixed(2)}s. Change only that part. Do not ask where.`
    : (location.pathname.includes('/review/')
      ? `Nothing is selected. The playhead is at ${Number(review?.state?.time || 0).toFixed(2)}s. If the request does not say where or for how long, ask before you edit.`
      : '');
  const messages = state.chat.filter(message => message.content !== 'Working on it…').map((message, index, all) => (
    message.role === 'user' && index === all.length - 1 && context ? {role: 'user', content: `${context}\n\n${message.content}`} : message
  ));
  try {
    const response = await fetch('/api/arve/chat', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({messages}),
    });
    const body = await response.json();
    state.chat.pop();
    state.chat.push({role: 'assistant', content: response.ok ? body.text : (body.error || 'No reply.')});
  } catch (error) {
    state.chat.pop();
    state.chat.push({role: 'assistant', content: error.message});
  } finally {
    state.sending = false;
    if (button) button.disabled = false;
    renderChat();
  }
}

function mountUpdate() {
  const bar = h('div', {class: 'arve-update', hidden: true},
    h('span', {id: 'arve-update-text'}, ''),
    h('button', {type: 'button', id: 'arve-update-now'}, 'Update now'));
  document.body.append(bar);
  const show = status => {
    if (!status || status.state === 'dev' || status.state === 'current' || status.state === 'error') { bar.hidden = true; return; }
    bar.hidden = false;
    const text = document.getElementById('arve-update-text');
    const button = document.getElementById('arve-update-now');
    if (status.state === 'available') text.textContent = `Update available (${status.version}).`;
    if (status.state === 'downloading') { text.textContent = `Downloading update… ${status.percent ?? 0}%`; button.disabled = true; }
    if (status.state === 'ready') { text.textContent = `Update ${status.version} is ready. Restarting…`; button.disabled = true; }
  };
  document.getElementById('arve-update-now').onclick = async () => {
    const button = document.getElementById('arve-update-now');
    button.disabled = true;
    try { await window.arveDesktop.installUpdate(); }
    catch (error) { document.getElementById('arve-update-text').textContent = error.message; button.disabled = false; }
  };
  if (window.arveDesktop) {
    window.arveDesktop.onUpdate(show);
    window.arveDesktop.checkForUpdates().then(show).catch(() => {});
  }
}

/** The combiner screenshots /pipeline/draft/?render=1, and piece stills use stage.html.
 *  Product chrome must not be in those frames. */
function rendering() {
  if (new URLSearchParams(location.search).get('render') === '1') return true;
  return /\/stage\.html$/.test(location.pathname);
}

function mount() {
  if (rendering()) return;
  paintBrand();
  if (!document.getElementById('arve-dock')) {
    const dock = h('div', {id: 'arve-dock', class: 'arve-dock'},
      h('button', {class: 'arve-btn ghost', type: 'button', onclick: showSettings}, 'Settings'),
      h('button', {class: 'arve-ask', type: 'button', onclick: () => openChat()},
        h('img', {alt: '', src: '/arve/branding/icon-64.png'}), 'Ask Arve'));
    document.body.append(dock);
  }
  mountUpdate();
  if (!state.data.settings.onboarded) showOnboarding();
}

async function boot() {
  let data;
  try { data = await (await fetch('/api/arve/bootstrap')).json(); }
  catch { return; }
  if (!data?.product) return;
  state.data = data;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
}

boot();
