// ARVE's guide, chat and settings. Injected into every page the editor serves.
// The page is plain HTML from the contentskills server; this file is the product.
import {maybeStartTour, replayTour} from './tour.js';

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
  return h('div', {class: 'arve-choices'}, ...state.data.providers.map(provider => h('div', {class: `arve-choice${provider.id === state.data.settings.provider ? ' on' : ''}`},
    h('button', {type: 'button', class: 'arve-choice-pick', onclick: async () => { await save({provider: provider.id}); redraw(); }},
      h('b', {}, provider.label), h('small', {}, provider.available ? provider.detail : `${provider.detail} Not connected yet.`)),
    h('button', {type: 'button', class: 'arve-btn ghost', onclick: async event => {
      event.stopPropagation();
      const status = document.getElementById('arve-test-status');
      if (status) status.textContent = `Testing ${provider.label}…`;
      const probe = await (await fetch('/api/arve/providers/test', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id: provider.id})})).json();
      if (status) status.textContent = `${provider.label}: ${probe.detail || (probe.ok ? 'Connected.' : 'Not connected.')}`;
    }}, 'Test'))));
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
  if (!provider) return null;
  const model = state.data.settings.models?.[provider.id] || provider.model || '';
  const effort = state.data.settings.efforts?.[provider.id] || '';
  return h('div', {},
    h('label', {class: 'arve-field'}, 'Model',
      h('input', {type: 'text', value: model, 'data-model': provider.id, spellcheck: 'false', placeholder: provider.kind === 'cli' ? 'e.g. opus, sonnet, or the model id' : ''})),
    provider.kind === 'cli' ? h('label', {class: 'arve-field'}, 'Effort',
      h('select', {'data-effort': provider.id},
        ...['', 'low', 'medium', 'high', 'max'].map(level => h('option', {value: level, selected: effort === level || null}, level || 'Default')))) : null);
}

function enginePayload(root) {
  const provider = root.querySelector('[data-engine-provider]')?.value;
  if (!provider) return null;
  const model = root.querySelector('[data-engine-model]')?.value;
  const key = root.querySelector('[data-engine-key]')?.value.trim();
  const keyId = root.querySelector('[data-engine-key-id]')?.value.trim();
  const secret = root.querySelector('[data-engine-secret]')?.value.trim();
  const patch = {selected: provider};
  if (provider === 'higgsfield') patch.higgsfield = {model, ...(keyId ? {keyId} : {}), ...(secret ? {secret} : {})};
  else patch[provider] = {model, ...(key ? {key} : {})};
  return patch;
}

async function collectAndSave(root, extra = {}) {
  const keys = {}, models = {};
  root.querySelectorAll('[data-key]').forEach(input => { if (input.value.trim()) keys[input.dataset.key] = input.value.trim(); });
  const efforts = {};
  root.querySelectorAll('[data-model]').forEach(input => { if (input.value.trim()) models[input.dataset.model] = input.value.trim(); });
  root.querySelectorAll('[data-effort]').forEach(input => { if (input.value.trim()) efforts[input.dataset.effort] = input.value.trim(); });
  await save({keys, models, efforts, ...extra});
  const engines = enginePayload(root);
  if (!engines) return;
  const response = await fetch('/api/arve/engines', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(engines)});
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Could not save the video engine.');
  state.data.engines = {...(state.data.engines || {}), selected: body.selected, accounts: body.accounts};
}

function engineFields() {
  const engines = state.data.engines || {providers: [], models: [], accounts: {}, selected: 'higgsfield'};
  const accounts = engines.accounts || {};
  const selectedId = state.engineProvider || engines.selected || 'higgsfield';
  const provider = (engines.providers || []).find(item => item.id === selectedId) || {id: selectedId, auth: 'bearer', keyHelp: '', note: ''};
  const account = accounts[selectedId] || {};
  const choices = (engines.models || []).filter(item => item.provider === selectedId);
  const modes = {text: 'text-to-video', image: 'image-to-video', avatar: 'avatar / lip-sync'};
  const modelSelect = h('select', {'data-engine-model': '1', 'aria-label': 'Model'});
  for (const item of choices) {
    const option = h('option', {value: item.id}, `${item.label} · ${item.priceLabel}`);
    if (item.id === account.model) option.selected = true;
    modelSelect.append(option);
  }
  const job = h('p', {class: 'arve-muted', id: 'arve-engine-modes'});
  const showJob = () => {
    const item = choices.find(choice => choice.id === modelSelect.value);
    job.textContent = item ? item.modes.map(mode => modes[mode] || mode).join(', ') : '';
  };
  modelSelect.addEventListener('change', showJob);
  showJob();
  const providerSelect = h('select', {'data-engine-provider': '1', 'aria-label': 'Video engine'});
  for (const item of engines.providers || []) {
    const option = h('option', {value: item.id}, item.label);
    if (item.id === selectedId) option.selected = true;
    providerSelect.append(option);
  }
  providerSelect.addEventListener('change', () => {
    state.engineProvider = providerSelect.value;
    showSettings();
  });
  const saved = provider.auth === 'key-pair'
    ? (account.set ? `saved ····${account.keyIdLast4 || ''}` : 'not saved')
    : (account.set ? `saved ····${account.last4 || ''}` : 'not saved');
  return h('div', {},
    h('label', {class: 'arve-field'}, 'Engine', providerSelect),
    h('p', {class: 'arve-muted'}, provider.keyHelp || ''),
    h('label', {class: 'arve-field'}, 'Model and price', modelSelect),
    job,
    provider.auth === 'key-pair'
      ? h('div', {},
        h('label', {class: 'arve-field'}, `Key id (${saved})`, h('input', {type: 'text', 'data-engine-key-id': '1', autocomplete: 'off', spellcheck: 'false', placeholder: account.set ? 'Leave blank to keep the saved key' : 'Key id'})),
        h('label', {class: 'arve-field'}, 'Secret', h('input', {type: 'password', 'data-engine-secret': '1', autocomplete: 'off', placeholder: 'Secret'})))
      : h('label', {class: 'arve-field'}, `API key (${saved})`, h('input', {type: 'password', 'data-engine-key': '1', autocomplete: 'off', placeholder: account.set ? 'Leave blank to keep the saved key' : 'Paste the API key'})),
    h('p', {class: 'arve-muted'}, 'A Google AI Pro plan cannot be connected directly. It includes $10 a month of API credit, which you claim in AI Studio on a personal Gmail account.'),
    h('p', {class: 'arve-status', id: 'arve-engine-status'}),
    h('button', {type: 'button', class: 'arve-btn ghost', onclick: testEngineKey}, 'Test key'),
  );
}

const STEPS = [
  {
    title: "I'm Alo.",
    body: () => h('div', {},
      h('img', {class: 'arve-hero-logo', alt: 'Alo', src: '/arve/branding/icon-256.png'}),
      h('h2', {}, "I'm Alo."),
      h('p', {}, 'I edit short videos with you inside ARVE. It is free for AdvertiseRobot.com members.'),
      h('p', {}, 'More about the studio: ', h('a', {href: 'https://transformaiton.net', target: '_blank', rel: 'noreferrer'}, 'transformaiton.net'), '.'),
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
      h('p', {class: 'arve-status', id: 'arve-test-status'}),
    ),
  },
  {
    title: 'Import a video',
    body: () => h('div', {},
      h('h2', {}, 'Import a video'),
      h('p', {}, 'Choose a video from your computer. It is copied into your ARVE library. You do not type a path.'),
      h('input', {id: 'arve-file', type: 'file', accept: 'video/*', style: 'display:none', onchange: onPickedFile}),
      h('button', {type: 'button', class: 'arve-btn', onclick: pickVideo}, 'Choose a video'),
      h('p', {id: 'arve-file-name', class: 'arve-status'}),
    ),
  },
  {
    title: 'Make an edit',
    body: () => h('div', {},
      h('h2', {}, 'Make an edit'),
      h('p', {}, 'Tell me what you want in the chat. A CLI connection can change the project. An API key can talk it through, and it cannot touch the files.'),
      h('p', {}, 'I will show you a storyboard first. Press Make my video when it looks right, then mark anything you want different on the review page.'),
    ),
  },
  {
    title: 'Editing tools',
    body: () => h('div', {},
      h('h2', {}, 'Editing tools'),
      h('p', {}, 'These are required. Alo installs only what this computer does not already have.'),
      h('ul', {id: 'arve-tool-list', class: 'arve-tools'}),
      h('button', {type: 'button', class: 'arve-btn', id: 'arve-setup', onclick: installTools}, 'Install what is missing'),
      h('p', {class: 'arve-status', id: 'arve-setup-status'}),
    ),
  },
];

async function uploadFile(file) {
  const status = document.getElementById('arve-file-name');
  if (status) status.textContent = `Copying ${file.name}…`;
  const response = await fetch('/api/import', {method: 'POST', headers: {'content-type': 'application/octet-stream', 'x-filename': file.name}, body: file});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not import that video.');
  if (status) status.textContent = `${file.name} is in your library.`;
  state.pendingVideo = body.project;
  return body;
}

async function onPickedFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try { await uploadFile(file); } catch (error) {
    const status = document.getElementById('arve-file-name');
    if (status) status.textContent = error.message;
  }
}

async function pickVideo() {
  let path = null;
  try { path = await window.arveDesktop?.pickVideo?.(); } catch { /* the browser uses the file input */ }
  if (path) {
    const response = await fetch('/api/import/path', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({path})});
    const body = await response.json().catch(() => ({}));
    const status = document.getElementById('arve-file-name');
    if (status) status.textContent = response.ok ? 'That video is in your library.' : (body.error || 'Could not import that video.');
    if (response.ok) state.pendingVideo = body.project;
    return;
  }
  document.getElementById('arve-file')?.click();
}

async function paintTools() {
  const list = document.getElementById('arve-tool-list');
  if (!list) return;
  const data = await (await fetch('/api/arve/tools')).json();
  state.toolsReady = Boolean(data.ready);
  list.replaceChildren(...data.lines.map(line => h('li', {class: line.ok ? 'ok' : 'miss'}, `${line.ok ? 'Installed' : 'Missing'} · ${line.name}${line.size ? ` (${line.size})` : ''}${line.ok ? '' : ` — ${line.detail}`}`)));
  const next = document.querySelector('#arve-onboarding .arve-row .arve-btn:last-child');
  if (next && steps()[state.step]?.title === 'Editing tools') next.disabled = !state.toolsReady;
}

async function installTools() {
  const button = document.getElementById('arve-setup');
  const status = document.getElementById('arve-setup-status');
  if (button) button.disabled = true;
  await fetch('/api/arve/setup', {method: 'POST'});
  if (state.setupTimer) clearInterval(state.setupTimer);
  state.setupTimer = setInterval(async () => {
    const job = await (await fetch('/api/arve/setup')).json();
    if (status) status.textContent = job.log?.at(-1) || (job.running ? 'Working…' : '');
    if (!job.running) {
      clearInterval(state.setupTimer);
      if (button) button.disabled = false;
      if (status) status.textContent = job.code === 0 ? 'Editing tools are installed.' : (job.log?.at(-1) || 'Setup stopped. The message above is the installer’s own error.');
      paintTools().catch(() => {});
    }
  }, 1500);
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

function steps() {
  // The coding tool that set ARVE up is already the editor. Do not ask for a second one.
  return state.data?.settings?.agent ? STEPS.filter((_, index) => index !== 1) : STEPS;
}

function showOnboarding() {
  const list = steps();
  const step = list[state.step] || list[0];
  const panel = h('div', {class: 'arve-dialog', id: 'arve-onboarding'},
    h('div', {class: 'arve-steps'}, ...list.map((_, index) => h('i', {class: index <= state.step ? 'on' : ''}))),
    h('div', {class: 'body'}, step.body()),
    h('div', {class: 'arve-row'},
      steps()[state.step]?.title === 'Editing tools' ? null : h('button', {type: 'button', class: 'arve-btn ghost', onclick: async () => { await save({onboarded: true}); closeLayer(); maybeStartTour(state.data.settings, {onSaved: applySettings}); }}, 'Skip'),
      state.step ? h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => { state.step -= 1; showOnboarding(); }}, 'Back') : null,
      h('button', {type: 'button', class: 'arve-btn', onclick: onNext, disabled: step?.title === 'Editing tools' && !state.toolsReady}, state.step === steps().length - 1 ? 'Start editing' : 'Next'),
    ),
  );
  openLayer('arve-backdrop', panel);
  if (step?.title === 'Editing tools') paintTools().catch(() => {});
}

async function onNext() {
  const root = document.getElementById('arve-onboarding');
  if (steps()[state.step]?.title === 'Connect your AI' && root) {
    const status = document.getElementById('arve-test-status');
    try {
      await collectAndSave(root);
      const probe = await (await fetch('/api/arve/providers/test', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id: state.data.settings.provider})})).json();
      if (status) status.textContent = probe.detail;
      if (!probe.ok && status) status.textContent = `${probe.detail} You can continue. You do not need to install another AI tool.`;
    } catch (error) { if (status) status.textContent = error.message; return; }
  }
  if (steps()[state.step]?.title === 'Editing tools' && !state.toolsReady) return;
  if (state.step === steps().length - 1) {
    await save({onboarded: true});
    closeLayer();
    if (state.pendingVideo) openChat(`Edit this video: ${state.pendingVideo}`);
    else maybeStartTour(state.data.settings, {onSaved: applySettings});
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
      h('p', {}, 'The coding tool you set ARVE up in applies notes. You do not need to install a second AI tool. API keys are chat only.'),
      choiceList(),
      keyFields(),
      modelField(),
      provider?.available ? h('p', {class: 'arve-muted'}, provider.login) : h('p', {class: 'arve-muted'}, 'Tell your agent: apply my notes'),
      h('p', {class: 'arve-status', id: 'arve-test-status'}),
      h('h2', {}, 'AI video'),
      engineFields(),
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: showCredits}, 'Credits'),
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => { closeLayer(); replayTour({onSaved: applySettings}); }}, 'Take the tour'),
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
  try {
    await collectAndSave(root);
    const probe = await (await fetch('/api/arve/providers/test', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id: state.data.settings.provider})})).json();
    if (status) status.textContent = probe.detail;
  } catch (error) { if (status) status.textContent = error.message; }
}

async function testEngineKey() {
  const root = document.getElementById('arve-settings');
  const status = document.getElementById('arve-engine-status');
  const provider = root?.querySelector('[data-engine-provider]')?.value;
  try {
    await collectAndSave(root);
    const probe = await (await fetch('/api/arve/engines/test', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({provider})})).json();
    if (status) status.textContent = probe.detail || probe.error || 'No answer.';
  } catch (error) { if (status) status.textContent = error.message; }
}

function showCredits() {
  const info = state.data.credits;
  openLayer('arve-backdrop', h('div', {class: 'arve-dialog'},
    h('header', {}, h('img', {alt: '', src: '/arve/branding/icon-64.png'}), h('b', {}, 'Credits'), h('span', {class: 'arve-grow'}), h('button', {class: 'arve-x', type: 'button', onclick: showSettings, 'aria-label': 'Back'}, '×')),
    h('div', {class: 'body'},
      h('h2', {}, info.product),
      h('p', {}, info.notice),
      h('p', {}, h('a', {href: 'https://transformaiton.net', target: '_blank', rel: 'noreferrer'}, 'transformaiton.net')),
      h('p', {}, `License ${info.license}.`),
    ),
    h('div', {class: 'arve-row'}, h('button', {type: 'button', class: 'arve-btn', onclick: showSettings}, 'Back')),
  ));
}

function renderChat() {
  const log = document.getElementById('arve-log');
  if (!log) return;
  log.replaceChildren(...state.chat.map(message => h('div', {class: `arve-bubble ${message.role === 'user' ? 'user' : 'assistant'}`},
    h('b', {class: 'arve-who'}, message.role === 'user' ? 'You' : 'Alo'),
    h('p', {}, message.content))));
  log.scrollTop = log.scrollHeight;
}

function openChat(seed) {
  const provider = selected();
  const note = provider?.edits
    ? 'Your connected editing assistant can change this project.'
    : 'Chat is available. Connect an editing assistant in Settings to change files.';
  openLayer('arve-layer', h('aside', {class: 'arve-drawer', id: 'arve-chat'},
    h('header', {}, h('img', {alt: '', src: '/arve/branding/icon-64.png'}),
      h('div', {class: 'arve-chat-id'}, h('b', {}, 'Alo'), h('span', {}, note)),
      h('span', {class: 'arve-grow'}),
      h('a', {class: 'arve-home', href: '/dashboard/', onclick: closeLayer}, 'Home'),
      h('button', {class: 'arve-x', type: 'button', onclick: closeLayer, 'aria-label': 'Close'}, '×')),
    h('div', {class: 'arve-actions'},
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => {
        const input = h('input', {type: 'file', accept: 'video/*', style: 'display:none', onchange: async event => {
          const file = event.target.files?.[0];
          if (!file) return;
          state.chat.push({role: 'assistant', content: `Importing ${file.name}…`});
          renderChat();
          try { const job = await uploadFile(file); state.chat.push({role: 'assistant', content: 'Opening the timeline…'}); if (job?.project) location.href = `/pipeline/review/?project=${encodeURIComponent(job.project)}`; }
          catch (error) { state.chat.push({role: 'assistant', content: error.message}); }
          renderChat();
        }});
        document.body.append(input); input.click();
      }}, 'Import video'),
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: learnStyle}, 'Learn a new style'),
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => {
        const input = document.getElementById('arve-input');
        input.value = 'Generate a video in my-video: ';
        input.focus();
      }}, 'Generate a clip')),
    h('div', {class: 'arve-log', id: 'arve-log'}),
    h('form', {class: 'arve-compose', onsubmit: onSend},
      h('textarea', {id: 'arve-input', placeholder: 'Ask how to add a video', required: true}),
      h('button', {class: 'arve-btn', type: 'submit', id: 'arve-send'}, 'Send')),
  ));
  if (!state.chat.length) {
    state.chat.push({role: 'assistant', content: 'Hi, I’m Alo. I can help you bring in a video, pick a style, or fix something in the edit.'});
    state.chat.push({role: 'assistant', content: 'Try one of these: import a video, open the timeline, or ask me how to change a scene.'});
  }
  renderChat();
  const log = document.getElementById('arve-log');
  if (log && !log.querySelector('.arve-suggest')) {
    const suggest = h('div', {class: 'arve-suggest'},
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => { document.getElementById('arve-input').value = 'How do I import a video?'; }}, 'How do I import a video?'),
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => { document.getElementById('arve-input').value = 'How do I open the timeline?'; }}, 'How do I open the timeline?'),
      h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => { document.getElementById('arve-input').value = 'How do I change a scene?'; }}, 'How do I change a scene?'));
    log.append(suggest);
  }
  if (seed) document.getElementById('arve-input').value = seed;
  document.getElementById('arve-input').focus();
}

async function learnStyle() {
  const url = window.prompt('Paste an Instagram, TikTok, or YouTube Shorts link');
  if (!url) return;
  const name = window.prompt('Name this editing style');
  if (!name) return;
  state.chat.push({role: 'user', content: `Learn a style named ${name} from ${url}`});
  state.chat.push({role: 'assistant', content: 'Downloading that reel…'});
  renderChat();
  try {
    const response = await fetch('/api/arve/styles', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({url, name})});
    const body = await response.json();
    state.chat.pop();
    state.chat.push({role: 'assistant', content: response.ok ? `Saved “${body.name}” on the Edit styles page.` : (body.error || 'Could not learn that style.')});
  } catch (error) {
    state.chat.pop();
    state.chat.push({role: 'assistant', content: error.message});
  }
  renderChat();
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
  try {
    const response = await fetch('/api/arve/chat', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({messages: state.chat.filter(message => message.content !== 'Working on it…')}),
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

function tellAlo(text) {
  const message = String(text || '').trim();
  if (!message) return;
  if (!document.getElementById('arve-chat')) openChat();
  const last = state.chat.at(-1);
  if (last?.role === 'assistant' && last.content === message) return;
  state.chat.push({role: 'assistant', content: message});
  renderChat();
}
window.arveTellAlo = tellAlo;

function versionText(info = {}) {
  const version = state.data?.product?.version || info.localVersion || '';
  const commit = String(info.head || state.data?.product?.commit || '').slice(0, 7);
  if (version && commit) return `Version ${version} · ${commit}`;
  if (version) return `Version ${version}`;
  return commit || '';
}

async function checkLatest(status, button, version) {
  status.textContent = 'Checking GitHub…';
  try {
    if (window.arveDesktop?.checkForUpdates) {
      const desk = await window.arveDesktop.checkForUpdates();
      if (desk?.version && !state.data?.product?.commit) version.textContent = `Version ${desk.version}`;
      if (desk?.state === 'available') {
        button.classList.add('behind');
        status.textContent = `GitHub has ${desk.version}. Press UPDATE TO LATEST.`;
        return desk;
      }
    }
    const check = await (await fetch('/api/arve/update')).json();
    version.textContent = versionText(check) || version.textContent;
    if (check.error || check.git === false) {
      status.textContent = check.error || check.detail || 'Could not check GitHub.';
      return check;
    }
    if (check.behind) {
      button.classList.add('behind');
      const remote = check.remoteVersion || check.remote?.slice(0, 7) || 'a newer version';
      status.textContent = `GitHub has ${remote}. Press UPDATE TO LATEST.`;
      return check;
    }
    button.classList.remove('behind');
    status.textContent = 'You are on the latest version.';
    return check;
  } catch (error) {
    status.textContent = error.message || 'Could not check GitHub.';
    return null;
  }
}

function mountFooter() {
  if (document.getElementById('arve-footer')) return;
  const version = h('span', {id: 'arve-footer-version', class: 'arve-footer-version'}, versionText());
  const status = h('span', {id: 'arve-footer-status'}, 'Checking GitHub…');
  const button = h('button', {type: 'button', id: 'arve-footer-update', class: 'arve-footer-update'}, 'UPDATE TO LATEST');
  const footer = h('footer', {id: 'arve-footer', class: 'arve-footer'},
    h('a', {class: 'arve-footer-brand', href: 'https://transformaiton.net', target: '_blank', rel: 'noreferrer'},
      h('img', {alt: '', src: '/arve/branding/icon-64.png'}),
      h('span', {}, 'transformaiton.net')),
    h('div', {class: 'arve-footer-mid'}, version, status, button),
    h('div', {class: 'arve-footer-end'},
      h('button', {type: 'button', class: 'arve-footer-tour', onclick: () => replayTour({onSaved: applySettings})}, 'TOUR'),
      h('a', {class: 'arve-footer-help', href: 'https://transformaiton.net/tools/Tnet_video_editor', target: '_blank', rel: 'noreferrer'},
        h('span', {class: 'arve-footer-i', 'aria-hidden': 'true'}, 'i'),
        'HELP')));
  document.body.append(footer);
  document.body.classList.add('arve-has-footer');
  checkLatest(status, button, version);
  button.onclick = async () => {
    button.disabled = true;
    status.textContent = 'Checking GitHub…';
    try {
      if (window.arveDesktop) {
        await window.arveDesktop.installUpdate();
        status.textContent = 'Updating…';
        return;
      }
      const check = await checkLatest(status, button, version);
      if (!check || check.error || !check.behind) {
        button.disabled = false;
        return;
      }
      const local = versionText(check) || 'this copy';
      const remote = check.remoteVersion || check.remote?.slice(0, 7) || 'GitHub';
      if (!confirm(`This computer has ${local}. GitHub has ${remote}. Update now?`)) {
        status.textContent = 'Saved on this device';
        button.disabled = false;
        return;
      }
      status.textContent = 'Downloading the latest version…';
      const response = await fetch('/api/arve/update', {method: 'POST', headers: {'content-type': 'application/json'}, body: '{}'});
      if (response.status === 202) {
        status.textContent = 'Updating. This page reloads when the editor is back.';
        const wait = async () => {
          await new Promise(resolve => setTimeout(resolve, 1500));
          try { const probe = await fetch('/api/arve/bootstrap'); if (probe.ok) location.reload(); else wait(); }
          catch { wait(); }
        };
        wait();
        return;
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Update failed.');
      status.textContent = body.detail || 'Saved on this device';
      location.reload();
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  };
}

/** The combiner screenshots /pipeline/draft/?render=1, and piece stills use stage.html.
 *  Product chrome must not be in those frames. */
function rendering() {
  if (new URLSearchParams(location.search).get('render') === '1') return true;
  return /\/(?:stage|caption-stage)\.html$/.test(location.pathname);
}

function mount() {
  if (rendering()) return;
  paintBrand();
  if (!document.getElementById('arve-dock')) {
    const dock = h('div', {id: 'arve-dock', class: 'arve-dock'},
      h('button', {class: 'arve-btn ghost', type: 'button', onclick: showSettings}, 'Settings'),
      h('button', {class: 'arve-ask', type: 'button', onclick: () => openChat()},
        h('img', {alt: '', src: '/arve/branding/icon-64.png'}), 'Ask Alo'),
      h('a', {class: 'arve-btn ghost', href: '/dashboard/'}, 'Home'));
    document.body.append(dock);
    document.body.classList.add('arve-has-bar');
  }
  mountFooter();
  if (!state.data.settings.onboarded) showOnboarding();
  else maybeStartTour(state.data.settings, {onSaved: applySettings});
}

function applySettings(settings) {
  if (settings) state.data.settings = {...state.data.settings, ...settings};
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
