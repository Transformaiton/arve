// The library on the review page. Pick a look, pick a tab, press Add.
// The piece is written into the storyboard at the playhead. No snippet to copy.
import {loadThemeFonts} from '/library/_shared/loader.js';

const TABS = [
  {id: 'effects', label: 'Effects', sources: ['moments', 'effects']},
  {id: 'scenes', label: 'Scenes', sources: ['three']},
  {id: 'transitions', label: 'Transitions', sources: ['transitions']},
  {id: 'fonts', label: 'Fonts', sources: ['fonts']},
  {id: 'captions', label: 'Captions', sources: ['captions']},
  {id: 'voiceover', label: 'Voiceover', sources: ['voiceover']},
  {id: 'overlays', label: 'Overlays', sources: ['overlays', 'text', 'd3', 'lottie', 'hud']},
];
const SKIP = new Set(['Time', 'On footage']);
const SAMPLE = '/library/_shared/sample/clip.mp4';

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'style') el.style.cssText = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter(child => child != null && child !== false && child !== ''));
  return el;
}

const json = async url => {
  const response = await fetch(url);
  if (!response.ok) throw Error(`${url}: ${response.status}`);
  return response.json();
};

async function optionalJson(url) {
  try { return await json(url); } catch { return null; }
}

function clock(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

function snippet(category, item) {
  if (category === 'moments') return JSON.stringify({name: item.id, at: 0, seconds: 3, where: 'all', amount: 1});
  if (category === 'effects') return JSON.stringify({name: item.id, at: 0, seconds: 2, where: 'all', amount: 1});
  if (category === 'transitions') return JSON.stringify({name: item.id, at: 0, seconds: 0.5});
  if (category === 'captions') return JSON.stringify({captions: item.id});
  if (category === 'voiceover') return JSON.stringify({voice: {provider: 'kokoro', voice: item.voice}});
  if (category === 'fonts') return item.family || item.name;
  return JSON.stringify({piece: item.piece});
}

async function loadSource(theme, category) {
  if (category === 'moments') return {category, catalog: await json('/library/_shared/signature/catalog.json')};
  if (category === 'voiceover') return {category, catalog: await json('/library/voiceover/catalog.json')};
  const own = await optionalJson(`/library/themes/${theme}/${category}/catalog.json`);
  const shared = await optionalJson(`/library/_shared/common/${category}/catalog.json`);
  if (!own && !shared?.items?.length) return null;
  if (!shared?.items?.length) return {category, catalog: own};
  if (!own) return {category, catalog: shared};
  const have = new Set(own.items.map(item => item.piece || item.id));
  const extra = shared.items.filter(item => !have.has(item.piece || item.id)).map(item => ({...item, shared: true}));
  return {category, catalog: {...own, items: [...own.items, ...extra]}};
}

function mediaFor(theme, category, item) {
  if (!item.src) return null;
  if (category === 'moments') return `/library/_shared/signature/${item.src}`;
  if (category === 'voiceover') return `/library/voiceover/${item.src}`;
  return `/library/themes/${theme}/${category}/${item.src}`;
}

/** Draw the library into #library and wire Add / drag onto the video. */
export function mountLibrary({project, theme, time, video, track, timeAt}) {
  const root = document.getElementById('library');
  if (!root) return;
  const kept = sessionStorage.getItem('arve-lib-note');
  if (kept) sessionStorage.removeItem('arve-lib-note');
  let banner = kept;
  const savedTheme = sessionStorage.getItem('arve-lib-theme');
  const savedTab = sessionStorage.getItem('arve-lib-tab');
  const state = {
    theme: savedTheme || theme || 'modern',
    tab: TABS.some(tab => tab.id === savedTab) ? savedTab : 'effects',
    query: '',
    themes: [],
    cache: new Map(),
    adding: false,
  };
  const playhead = h('span', {class: 'hint', id: 'lib-at'});
  const status = h('p', {class: 'lib-status'});
  const list = h('div', {class: 'lib-list'});
  const themeRow = h('div', {class: 'lib-row'});
  const tabRow = h('div', {class: 'lib-row'});
  const search = h('input', {type: 'search', placeholder: 'Filter this tab', 'aria-label': 'Filter the library'});
  const useLook = h('button', {type: 'button', class: 'quiet', id: 'lib-use'}, 'Use this look');

  root.replaceChildren(
    h('div', {class: 'lib-head'}, h('span', {class: 'eyebrow'}, 'Library'), playhead),
    h('div', {class: 'lib-scroll'},
      h('button', {type: 'button', class: 'arrow', 'aria-label': 'Previous looks', onclick: () => themeRow.scrollBy({left: -180, behavior: 'smooth'})}, '‹'),
      themeRow,
      h('button', {type: 'button', class: 'arrow', 'aria-label': 'Next looks', onclick: () => themeRow.scrollBy({left: 180, behavior: 'smooth'})}, '›'),
    ),
    h('div', {class: 'lib-use'}, useLook, h('button', {type: 'button', class: 'primary', id: 'lib-auto', onclick: editForMe}, 'Edit it for me')),
    h('div', {class: 'lib-scroll'},
      h('button', {type: 'button', class: 'arrow', 'aria-label': 'Previous tabs', onclick: () => tabRow.scrollBy({left: -160, behavior: 'smooth'})}, '‹'),
      tabRow,
      h('button', {type: 'button', class: 'arrow', 'aria-label': 'Next tabs', onclick: () => tabRow.scrollBy({left: 160, behavior: 'smooth'})}, '›'),
    ),
    search,
    status,
    list,
    h('p', {class: 'lib-note'}, 'Park the playhead, then Add. You can still paste a snippet into the chat and let the AI place it.'),
  );

  const showAt = () => { playhead.textContent = `Playhead ${clock(time())}`; };
  showAt();
  video?.addEventListener('timeupdate', showAt);
  video?.addEventListener('seeked', showAt);

  function paintTabs() {
    tabRow.replaceChildren(...TABS.map(tab => h('button', {
      type: 'button',
      class: 'chip',
      'aria-pressed': String(tab.id === state.tab),
      onclick: () => { state.tab = tab.id; sessionStorage.setItem('arve-lib-tab', tab.id); paintTabs(); draw().catch(fail); },
    }, tab.label)));
  }

  function paintThemes() {
    themeRow.replaceChildren(...state.themes.map(name => h('button', {
      type: 'button',
      class: 'chip',
      'aria-pressed': String(name === state.theme),
      onclick: () => { state.theme = name; sessionStorage.setItem('arve-lib-theme', name); paintThemes(); draw().catch(fail); },
    }, name.replaceAll('-', ' '))));
    const current = themeRow.querySelector('[aria-pressed="true"]');
    current?.scrollIntoView({inline: 'nearest', block: 'nearest'});
  }

  async function entries() {
    const key = `${state.theme}:${state.tab}`;
    if (state.cache.has(key)) return state.cache.get(key);
    const tab = TABS.find(item => item.id === state.tab);
    const loaded = (await Promise.all(tab.sources.map(source => loadSource(state.theme, source)))).filter(Boolean);
    const rows = [];
    for (const {category, catalog} of loaded) {
      for (const item of catalog.items ?? []) {
        if (SKIP.has(item.group)) continue;
        rows.push({category, item, catalog: catalog.title || category});
      }
    }
    state.cache.set(key, rows);
    return rows;
  }

  function card(row) {
    const {category, item} = row;
    const src = mediaFor(state.theme, category, item);
    const preview = h('div', {class: 'preview'});
    let videoEl = null;
    if (category === 'fonts') {
      preview.append(h('div', {class: 'specimen', style: `font-family:"${item.family}"`}, item.family || item.name));
    } else if (category === 'voiceover' && src) {
      const button = h('button', {type: 'button', class: 'play', 'aria-label': `Play ${item.name}`}, 'Play');
      const audio = new Audio(src);
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (!audio.paused) { audio.pause(); button.textContent = 'Play'; return; }
        audio.play().then(() => { button.textContent = 'Pause'; }).catch(() => {});
      });
      audio.addEventListener('ended', () => { button.textContent = 'Play'; });
      preview.append(button);
    } else if (src) {
      videoEl = h('video', {src, muted: true, loop: true, playsinline: true, preload: 'metadata'});
      videoEl.addEventListener('error', () => {
        videoEl.remove();
        preview.append(h('span', {class: 'ph'}, item.name));
      });
      preview.append(videoEl);
    } else if (item.piece) {
      preview.dataset.piece = item.piece;
    } else preview.append(h('span', {class: 'ph'}, item.name));

    const addButton = h('button', {type: 'button', class: 'primary', onclick: event => { event.stopPropagation(); place(row, time()); }}, category === 'fonts' ? 'About' : 'Add');
    const copyButton = h('button', {type: 'button', class: 'quiet', onclick: async event => {
      event.stopPropagation();
      try { await navigator.clipboard.writeText(snippet(category, item)); copyButton.textContent = 'Copied'; setTimeout(() => { copyButton.textContent = 'Copy'; }, 1000); }
      catch { copyButton.textContent = 'Copy failed'; }
    }}, 'Copy');
    const node = h('article', {class: 'lib-card', draggable: category !== 'fonts' ? 'true' : null},
      preview,
      h('div', {class: 'meta'},
        h('b', {}, item.name || item.family),
        h('p', {}, item.description || item.note || ''),
        h('div', {class: 'row'}, addButton, copyButton),
      ),
    );
    node.addEventListener('dragstart', event => {
      event.dataTransfer.setData('text/plain', `arve:${JSON.stringify({category, id: item.id, theme: state.theme})}`);
      event.dataTransfer.effectAllowed = 'copy';
    });
    node.activate = () => {
      videoEl?.play().catch(() => {});
      if (preview.dataset.piece && !preview.querySelector('iframe')) {
        const frame = h('iframe', {
          src: `/library/_shared/stage.html?theme=${encodeURIComponent(state.theme)}&piece=${encodeURIComponent(preview.dataset.piece)}${item.over ? '&clear=1' : ''}`,
          title: item.name,
          tabindex: '-1',
        });
        preview.append(frame);
      }
    };
    node.deactivate = () => { videoEl?.pause(); };
    return node;
  }

  async function draw() {
    status.textContent = 'Loading…';
    if (state.tab === 'fonts') loadThemeFonts(state.theme).catch(() => {});
    const rows = await entries();
    const q = state.query;
    const shown = rows.filter(row => !q || [row.item.name, row.item.family, row.item.id, row.item.description, row.item.note, row.catalog].filter(Boolean).join(' ').toLowerCase().includes(q));
    list.replaceChildren(...(shown.length ? shown.map(card) : [h('p', {class: 'empty'}, 'Nothing in this tab matches.')]));
    status.textContent = banner || `${shown.length} in ${state.theme.replaceAll('-', ' ')}`;
    banner = '';
    observe();
  }

  let observer;
  function observe() {
    observer?.disconnect();
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) entry.target.activate?.();
        else entry.target.deactivate?.();
      }
    }, {root: list, rootMargin: '80px'});
    for (const child of list.children) if (child.activate) observer.observe(child);
  }

  function fail(error) { status.textContent = error.message || 'The library could not load.'; }

  async function place(row, at) {
    if (state.adding) return;
    state.adding = true;
    status.textContent = 'Adding…';
    try {
      const response = await fetch(`/api/projects/${project}/library`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({op: 'add', theme: state.theme, category: row.category, id: row.item.id, at}),
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(out.error || 'Could not add that.');
      sessionStorage.setItem('arve-lib-theme', state.theme);
      sessionStorage.setItem('arve-lib-tab', state.tab);
      if (out.applied === false) { status.textContent = out.summary; state.adding = false; return; }
      sessionStorage.setItem('arve-lib-note', out.summary);
      sessionStorage.setItem('arve-review-time', String(at));
      status.textContent = out.summary;
      location.reload();
    } catch (error) {
      state.adding = false;
      status.textContent = error.message;
    }
  }

  async function editForMe() {
    const button = document.getElementById('lib-auto');
    if (button) button.disabled = true;
    status.textContent = 'Starting the edit…';
    const sel = window.__review?.state?.sel;
    try {
      const response = await fetch('/api/arve/edit', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({project, theme: state.theme, ...(sel ? {start: sel.start, end: sel.end} : {})}),
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(out.error || 'Could not start.');
      const timer = setInterval(async () => {
        const job = await (await fetch('/api/arve/jobs?id=edit')).json();
        status.textContent = (job.log || []).slice(-2).join(' · ') || 'Editing…';
        if (!job.running) {
          clearInterval(timer);
          if (button) button.disabled = false;
          status.textContent = job.code === 0 ? 'Edit finished. Reload to watch it.' : ((job.log || []).at(-1) || 'The edit stopped.');
          if (job.code === 0) location.reload();
        }
      }, 2000);
    } catch (error) {
      if (button) button.disabled = false;
      status.textContent = error.message;
    }
  }

  useLook.addEventListener('click', async () => {
    if (state.theme === theme) { status.textContent = 'This video already uses that look.'; return; }
    status.textContent = 'Switching look…';
    try {
      const response = await fetch(`/api/projects/${project}/library`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({op: 'theme', theme: state.theme}),
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(out.error || 'Could not switch the look.');
      sessionStorage.setItem('arve-lib-theme', state.theme);
      sessionStorage.setItem('arve-lib-tab', state.tab);
      sessionStorage.setItem('arve-lib-note', out.summary || 'Look updated.');
      sessionStorage.setItem('arve-review-time', String(time()));
      location.reload();
    } catch (error) { status.textContent = error.message; }
  });

  search.addEventListener('input', () => { state.query = search.value.trim().toLowerCase(); draw().catch(fail); });

  function accept(event) {
    const text = event.dataTransfer?.types?.includes('text/plain');
    if (!text) return false;
    event.preventDefault();
    return true;
  }
  function onDrop(event, at) {
    const raw = event.dataTransfer.getData('text/plain') || '';
    if (!raw.startsWith('arve:')) return;
    event.preventDefault();
    try {
      const data = JSON.parse(raw.slice(5));
      place({category: data.category, item: {id: data.id}}, Number.isFinite(at) ? at : time());
    } catch { status.textContent = 'Could not read that piece.'; }
  }
  const screen = document.getElementById('screen');
  for (const el of [screen, track].filter(Boolean)) {
    el.addEventListener('dragover', event => { if (accept(event)) el.classList.add('lib-hot'); });
    el.addEventListener('dragleave', () => el.classList.remove('lib-hot'));
    el.addEventListener('drop', event => {
      el.classList.remove('lib-hot');
      const at = el === track && timeAt ? timeAt(event) : time();
      onDrop(event, at);
    });
  }

  paintTabs();
  json('/library/themes/index.json').then(names => {
    state.themes = names;
    if (!names.includes(state.theme)) state.theme = theme || names[0];
    paintThemes();
    return draw();
  }).catch(fail);
}
