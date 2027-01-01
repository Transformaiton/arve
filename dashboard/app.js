// Master dashboard. Shows every piece of one theme (?theme=<name>): a theme is a unified style —
// its own fonts, captions, effects and animations — in library/themes/<name>/.
// No build step: the catalogs are the source of truth, this file only draws them.
import {mountCaptions} from '/library/_shared/captions.js';
import {loadTheme, loadThemeFonts} from '/library/_shared/loader.js';
import {themePath, COMMON} from '/library/_shared/themes.js';

const themeNames = await (await fetch('/library/themes/index.json')).json();
const requested = new URLSearchParams(location.search).get('theme');
const THEME = themeNames.includes(requested) ? requested : themeNames[0];
const BASE = `/library/${themePath(THEME)}`;
const theme = await loadTheme(THEME), ORDER = theme.categories;
const {styles: captionStyles} = await import(`${BASE}/captions/styles.js`);
const STAGE = `/library/_shared/stage.html?theme=${THEME}`;

/** Tiny element builder: h('div', {class: 'x', onclick}, child, 'text'). */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'muted') { el.muted = el.defaultMuted = true; el.setAttribute('muted', ''); }      // the attribute alone leaves a scripted <video> audible
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'style') el.style.cssText = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter(c => c != null && c !== false && c !== ''));
  return el;
}
const json = url => fetch(url).then(r => { if (!r.ok) throw Error(`${url}: ${r.status}`); return r.json(); });
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Voices are not a matter of style, so every theme shares one voiceover catalog.
// "Effects" on the page (catalog id "moments": scripted set pieces such as gta6_poster, reel_flythrough) are the same
// in every theme, so they share one catalog too, shown just before the theme's own effects catalog, titled "Filters".
const SHARED = {voiceover: '/library/voiceover', moments: '/library/_shared/signature'};
const dir = id => SHARED[id] ?? `${BASE}/${id}`;
const SECTIONS = ORDER.includes('effects') ? ORDER.flatMap(id => id === 'effects' ? ['moments', id] : [id]) : ['moments', ...ORDER];
const catalogs = await Promise.all(SECTIONS.map(id => json(`${dir(id)}/catalog.json`)));
// Shared pieces (library/_shared/common) are worn by every theme: listed in the theme's section of the same name (marked
// "shared"), or as their own section when the theme has none. A theme's own piece of the same name wins.
const COMMON_CATS = ['overlays', 'd3', 'three'];
for (const id of COMMON_CATS) {
  const shared = await fetch(`/library/${COMMON}/${id}/catalog.json`).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!shared?.items?.length) continue;
  const own = catalogs.find(c => c.id === id), have = new Set(own?.items.map(i => i.piece));
  const items = shared.items.filter(i => !have.has(i.piece)).map(i => ({...i, shared: true}));
  if (own) { own.items.push(...items); own.groups = [...new Set([...(own.groups ?? []), ...(shared.groups ?? [])])]; }
  else catalogs.push({...shared, items});
}
const byId = Object.fromEntries(catalogs.map(c => [c.id, c]));
const SAMPLE = '/library/_shared/sample/clip.mp4';
const words = (await json('/library/_shared/sample/words.json')).words;

await loadThemeFonts(THEME);   // every font in the theme, for specimens and caption styles

// ---------- activation: only on-screen cards play video, run WebGL or update captions ----------
const liveCaptions = new Set();
const io = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const card = entry.target;
    if (entry.isIntersecting) card.activate?.(); else card.deactivate?.();
  }
}, {rootMargin: '200px'});
requestAnimationFrame(function tick() { for (const c of liveCaptions) c.handle.seek(c.video.currentTime); requestAnimationFrame(tick); });

const loopVideo = (src, {muted = true} = {}) => h('video', {src, loop: true, muted, playsinline: true, preload: 'metadata'});

let previewGen = 0, previewWait = 0;
function syncStylesLoading() {
  const loading = document.getElementById('styles-loading');
  if (loading) loading.hidden = previewWait <= 0;
}
function beginPreview() {
  const gen = previewGen;
  previewWait++;
  syncStylesLoading();
  let done = false;
  return () => {
    if (done || gen !== previewGen) return;
    done = true;
    previewWait = Math.max(0, previewWait - 1);
    syncStylesLoading();
  };
}
function mediaWait() {
  return h('div', {class: 'media-wait'}, 'LOADING');
}
function whenVideoReady(video, done) {
  if (!video) return;
  video.style.opacity = '0';
  const ready = () => {
    if (video.readyState >= 2 && video.videoWidth > 0) {
      video.style.opacity = '1';
      done();
    }
  };
  video.addEventListener('loadeddata', ready);
  video.addEventListener('playing', ready);
  video.addEventListener('error', () => {
    video.style.opacity = '0';
    const src = video.getAttribute('src');
    if (!src) return;
    const tries = Number(video.dataset.tries || 0);
    video.dataset.tries = String(tries + 1);
    setTimeout(() => { video.src = `${src}${src.includes('?') ? '&' : '?'}r=${Date.now()}`; video.play().catch(() => {}); }, Math.min(8000, 900 + tries * 400));
  });
  if (video.readyState >= 2) ready();
}
function thumbLooksBlank(img) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 16; canvas.height = 16;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;
    let min = 255, max = 0;
    for (let i = 0; i < data.length; i += 4) {
      const v = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return max - min < 10;
  } catch {
    return false;
  }
}

// ---------- one shared audio player for the voiceover section ----------
const audio = new Audio();
let playingButton = null, playingBar = null;
function toggleAudio(src, button, bar) {
  if (playingButton === button && !audio.paused) { audio.pause(); return; }
  if (playingButton !== button) { audio.src = src; resetAudioUi(); playingButton = button; playingBar = bar; }
  audio.play();
}
function resetAudioUi() { if (playingButton) playingButton.textContent = '▶'; if (playingBar) playingBar.style.width = '0'; }
audio.addEventListener('play', () => { if (playingButton) playingButton.textContent = '❚❚'; });
audio.addEventListener('pause', () => { if (playingButton) playingButton.textContent = '▶'; });
audio.addEventListener('ended', resetAudioUi);
audio.addEventListener('timeupdate', () => { if (playingBar && audio.duration) playingBar.style.width = `${audio.currentTime / audio.duration * 100}%`; });

// ---------- cards ----------
const cardText = (name, id, description, tag) => h('div', {class: 'body'},
  tag && h('span', {class: 'tag'}, tag), h('h3', {}, name), h('span', {class: 'id'}, id), h('p', {}, description));

/** A looping clip: effects and transitions. */
function effectCard(item, category = 'effects') {
  const video = item.src
    ? h('video', {loop: true, muted: true, playsinline: true, preload: 'none'})
    : loopVideo(SAMPLE);
  const wait = mediaWait();
  const media = h('div', {class: 'media'}, video, wait);
  const card = h('button', {class: 'card', style: '--ratio:9/16', onclick: () => openModal(category, item)},
    media, h('div', {class: 'body'}, h('h3', {}, item.name)));
  let done = () => {};
  whenVideoReady(video, () => { wait.hidden = true; done(); });
  card.activate = () => {
    if (!card.dataset.preview) { card.dataset.preview = '1'; done = beginPreview(); }
    if (item.src && !video.getAttribute('src')) video.src = `${dir(category)}/${item.src}`;
    video.play().catch(() => {});
  };
  card.deactivate = () => video.pause();
  return card;
}

function pieceCard(category, item) {
  const video = h('video', {loop: true, muted: true, playsinline: true, preload: 'none'});
  const wait = mediaWait();
  const media = h('div', {class: 'media'}, video, wait);
  const card = h('button', {class: 'card', onclick: () => openModal(category, item)}, media, h('div', {class: 'body'}, h('h3', {}, item.name)));
  card.style.setProperty('--ratio', '9/16');
  let done = () => {};
  whenVideoReady(video, () => { wait.hidden = true; done(); });
  const src = `/api/arve/piece-preview?theme=${encodeURIComponent(THEME)}&piece=${encodeURIComponent(item.piece)}`;
  card.activate = () => {
    if (!card.dataset.preview) { card.dataset.preview = '1'; done = beginPreview(); }
    if (!video.getAttribute('src')) video.src = src;
    video.play().catch(() => {});
  };
  card.deactivate = () => video.pause();
  return card;
}

function captionCard(item) {
  const style = captionStyles.find(s => s.id === item.id);
  const video = h('video', {loop: true, muted: true, playsinline: true, preload: 'none'});
  const wait = mediaWait();
  const media = h('div', {class: 'media'}, video, wait);
  const card = h('button', {class: 'card', style: '--ratio:9/16', onclick: () => openModal('captions', {...style, ...item})},
    media, h('div', {class: 'body'}, h('h3', {}, style.name || item.name || item.id)));
  let done = () => {};
  whenVideoReady(video, () => { wait.hidden = true; done(); });
  const src = `/api/arve/piece-preview?theme=${encodeURIComponent(THEME)}&piece=${encodeURIComponent(`captions/${item.id}`)}`;
  card.activate = () => {
    if (!card.dataset.preview) { card.dataset.preview = '1'; done = beginPreview(); }
    if (!video.getAttribute('src')) video.src = src;
    video.play().catch(() => {});
  };
  card.deactivate = () => video.pause();
  return card;
}

function fontCard(item, sample) {
  const specimen = h('div', {class: 'specimen', style: `font-family:"${item.family}";font-weight:${item.weights.at(-1)}`}, sample());
  const card = h('article', {class: 'card font-card'}, specimen,
    item.weights.length > 1 && h('div', {class: 'weights', style: `font-family:"${item.family}"`}, item.weights.map(w => h('span', {style: `font-weight:${w};margin-right:14px`}, `Weight ${w}`))),
    h('div', {class: 'alphabet', style: `font-family:"${item.family}";font-weight:${item.weights[0]}`}, 'AaBbCcDdEeFfGg 0123456789 ?!&$%'),
    cardText(item.family, item.file.replace('files/', ''), item.note, `${item.group} · ${item.license}`));
  card.specimen = specimen;
  return card;
}

function voiceCard(item) {
  const fill = h('i'), button = h('button', {class: 'play', 'aria-label': `Play ${item.name}`}, '▶');
  const src = `/library/voiceover/${item.src}`;
  const bar = h('div', {class: 'bar', onclick: e => { if (playingButton === button && audio.duration) audio.currentTime = e.offsetX / e.currentTarget.clientWidth * audio.duration; }}, fill);
  button.addEventListener('click', () => toggleAudio(src, button, fill));
  return h('article', {class: 'card voice'},
    h('div', {class: 'row'}, button, h('div', {}, h('span', {class: 'tag'}, item.provider), h('h3', {}, item.name))),
    bar,
    h('div', {class: 'facts'}, [`voice: ${item.voice}`, item.model, item.settings, clock(item.seconds), item.wpm && `${item.wpm} words/min`].filter(Boolean).map(f => h('span', {}, f))),
    h('p', {}, item.note), h('blockquote', {}, item.script));
}

// ---------- one tab at a time, so the page does not build every preview at once ----------
const sections = document.getElementById('sections');
const tabs = document.getElementById('tabs');
const chipBar = document.getElementById('chips');
const state = {query: '', group: null, tab: catalogs[0]?.id, shown: 999};
let currentCards = [];
let pendingItems = [];
let loadMore = null;

function cardFor(catalog, item, sampleText) {
  const card = {effects: () => effectCard(item), transitions: () => effectCard(item, 'transitions'), moments: () => effectCard(item, 'moments'), captions: () => captionCard(item), voiceover: () => voiceCard(item),
    fonts: () => fontCard(item, () => sampleText)}[catalog.id]?.() ?? pieceCard(catalog.id, item);
  const style = catalog.id === 'captions' ? captionStyles.find(s => s.id === item.id) : null;
  card.dataset.group = item.group || '';
  card.dataset.search = [item.id, item.name, item.family, item.group, item.description, item.note, item.voice, style?.name, style?.description, style?.font].filter(Boolean).join(' ').toLowerCase();
  return card;
}

function showTab(id) {
  state.tab = id;
  state.shown = 999;
  const catalog = byId[id];
  if (!catalog) return;
  for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.dataset.tab === id));
  const counts = new Map();
  for (const item of catalog.items) if (item.group) counts.set(item.group, (counts.get(item.group) || 0) + 1);
  state.group = null;
  const groups = ['All', ...(catalog.groups ?? []).filter(group => counts.get(group))];
  chipBar.replaceChildren(...groups.map(group => h('button', {class: 'chip', 'aria-pressed': String(group === 'All'), onclick: event => {
    state.group = group === 'All' ? null : group;
    state.shown = 999;
    for (const chip of chipBar.children) chip.setAttribute('aria-pressed', String(chip === event.currentTarget));
    drawVisible();
  }}, group)));
  let sampleText = 'Five ways to make money';
  pendingItems = catalog.items;
  currentCards = [];
  const grid = h('div', {class: 'grid', id: 'piece-grid'});
  loadMore = h('button', {type: 'button', class: 'chip', id: 'load-more', onclick: () => { state.shown += 5; drawVisible(); }}, 'Load more');
  const section = h('section', {id: catalog.id},
    h('header', {}, h('h2', {}, catalog.title), h('span', {class: 'count', id: 'tab-count'})),
    h('p', {class: 'summary', hidden: true}, catalog.summary),
    h('p', {class: 'edit-loading', id: 'styles-loading'}, 'LOADING'),
    catalog.id === 'fonts' && h('div', {class: 'tryout'}, h('label', {for: 'font-sample'}, 'Sample text'), h('input', {id: 'font-sample', value: sampleText, oninput: event => {
      sampleText = event.target.value || 'Five ways to make money';
      for (const card of currentCards) if (card.specimen) card.specimen.textContent = sampleText;
    }})),
    grid,
    loadMore);
  sections.replaceChildren(section);
  drawVisible(sampleText);
}

function drawVisible(sampleText = 'Five ways to make money') {
  const catalog = byId[state.tab];
  const grid = document.getElementById('piece-grid');
  const loading = document.getElementById('styles-loading');
  if (!catalog || !grid) return;
  previewGen++;
  previewWait = 0;
  if (loading) loading.hidden = false;
  const matched = pendingItems.filter(item => {
    const search = [item.id, item.name, item.family, item.group, item.description, item.note, item.voice].filter(Boolean).join(' ').toLowerCase();
    return (!state.query || search.includes(state.query)) && (!state.group || item.group === state.group);
  });
  const slice = matched.slice(0, state.shown);
  currentCards = slice.map(item => cardFor(catalog, item, sampleText));
  grid.replaceChildren(...currentCards);
  for (const card of currentCards) if (card.activate) io.observe(card);
  if (loadMore) loadMore.hidden = slice.length >= matched.length;
  const count = document.getElementById('tab-count');
  if (count) count.textContent = `${slice.length} of ${matched.length} pieces`;
  document.getElementById('empty').hidden = matched.length > 0;
  syncStylesLoading();
}

tabs.append(...catalogs.map(catalog => h('button', {type: 'button', 'data-tab': catalog.id, 'aria-pressed': 'false', onclick: () => showTab(catalog.id)}, `${catalog.title} (${catalog.items.length})`)));
document.getElementById('tally').textContent = theme.title;
const themePick = document.getElementById('themes');
themePick.append(...themeNames.map(name => h('option', {value: name, selected: name === THEME || null}, name[0].toUpperCase() + name.slice(1).replaceAll('-', ' '))));
themePick.addEventListener('change', () => { location.href = `/dashboard/styles.html?theme=${themePick.value}`; });
fetch('/api/arve/styles').then(r => r.json()).then(data => {
  const host = document.getElementById('learned');
  if (!host || !data.styles?.length) return;
  host.append(h('p', {}, 'Styles you learned: ' + data.styles.map(style => style.name).join(', ')));
}).catch(() => {});

function applyFilter() { drawVisible(); }
document.getElementById('search').addEventListener('input', event => { state.query = event.target.value.trim().toLowerCase(); state.shown = 999; applyFilter(); });
document.getElementById('learn-style')?.addEventListener('click', async () => {
  const url = window.prompt('Paste an Instagram, TikTok, or YouTube Shorts link');
  if (!url) return;
  const name = window.prompt('Name this editing style');
  if (!name) return;
  const tally = document.getElementById('tally');
  if (tally) tally.textContent = 'LOADING';
  const response = await fetch('/api/arve/styles', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({url, name})});
  const body = await response.json().catch(() => ({}));
  if (tally) tally.textContent = response.ok ? `Saved “${body.name}”.` : (body.error || 'Could not learn that style.');
});
showTab(byId.overlays ? 'overlays' : catalogs[0].id);
setTimeout(() => {
  for (const catalog of catalogs) {
    if (catalog.id === state.tab) continue;
    for (const item of catalog.items.slice(0, 8)) {
      if (item.src) { const warm = new Image(); warm.src = `/api/arve/effect-thumb?theme=${encodeURIComponent(THEME)}&id=${encodeURIComponent(item.id)}`; }
    }
  }
}, 1200);

// ---------- detail view ----------
const modal = document.getElementById('modal'), stage = document.getElementById('modal-stage'), info = document.getElementById('modal-info');
let modalCleanup = () => {};

function openModal(category, item) {
  audio.pause(); modalCleanup(); modalCleanup = () => {};
  let snippet, path, controls = null, ratio = '1';
  if (category === 'effects' || category === 'transitions' || category === 'moments') {
    ratio = item.portrait ? '9/16' : '470/450';
    const media = item.src ? h('video', {src: `${dir(category)}/${item.src}`, loop: true, controls: true, autoplay: true, playsinline: true, muted: true})      // everything starts muted; unmute with the player's controls
      : h('div', {style: 'display:grid;place-items:center;height:100%;color:var(--muted,#aaa);font:13px system-ui'}, 'Preview unavailable');
    stage.replaceChildren(h('div', {class: 'frame', style: `--ratio:${ratio}`}, media));
    snippet = {effects: `{"effect": {"name": "${item.id}", "amount": 0.4, "where": "in"}}`, transitions: `{"transition": {"name": "${item.id}", "seconds": 0.5}}`,
      moments: `{"name": "${item.id}", "at": 0, "seconds": 3, "where": "all", "amount": 1, "props": {}}`}[category];
    path = item.src ? `${dir(category).slice(1)}/${item.src}` : null;
  } else if (category === 'captions') {
    ratio = '9/16';
    const video = h('video', {src: SAMPLE, loop: true, controls: true, autoplay: true, playsinline: true, muted: true});
    const layer = h('div', {class: 'cap-layer', style: 'pointer-events:none'});
    const entry = {video, handle: mountCaptions(layer, captionStyles.find(s => s.id === item.id), words)};
    liveCaptions.add(entry); modalCleanup = () => liveCaptions.delete(entry);
    stage.replaceChildren(h('div', {class: 'frame', style: `--ratio:${ratio}`}, video, layer));
    snippet = `{"captions": "${item.id}"}`; path = `library/${themePath(THEME)}/captions/styles.js`;
  } else {
    ratio = item.over || item.tall ? '9/16' : '1';
    const under = item.over ? h('video', {src: SAMPLE, loop: true, autoplay: true, muted: true, playsinline: true}) : null;
    const frame = h('iframe', {src: `${STAGE}&piece=${item.piece}${item.over ? '&clear=1' : ''}`, title: item.name, allowtransparency: 'true'});
    const range = h('input', {type: 'range', min: '0', max: '1', step: '0.01', value: '0', 'aria-label': 'Scrub'});
    const out = h('output', {}, '0.00s');
    let playing = true;
    const toggle = h('button', {onclick: () => { playing = !playing; toggle.textContent = playing ? 'Pause' : 'Play'; frame.contentWindow.postMessage(playing ? {play: true} : {seek: Number(range.value)}, '*'); }}, 'Pause');
    range.addEventListener('input', () => { playing = false; toggle.textContent = 'Play'; out.textContent = `${Number(range.value).toFixed(2)}s`; frame.contentWindow.postMessage({seek: Number(range.value)}, '*'); });
    const onMessage = e => {
      if (e.source !== frame.contentWindow) return;
      if (e.data.ready) range.max = String(e.data.duration);
      if (typeof e.data.t === 'number' && playing) { range.value = String(e.data.t); out.textContent = `${e.data.t.toFixed(2)}s`; }
    };
    addEventListener('message', onMessage); modalCleanup = () => removeEventListener('message', onMessage);
    stage.replaceChildren(h('div', {class: 'frame', style: `--ratio:${ratio}`}, under, frame));
    controls = h('div', {class: 'ctl'}, toggle, range, out);
    snippet = `{"piece": "${item.piece}"}`;
    path = category === 'lottie' ? `library/${themePath(THEME)}/lottie/animations/${item.id}.json` : `library/${item.shared ? COMMON : themePath(THEME)}/${category}/pieces/${item.id}.js`;
  }
  const copy = h('button', {onclick: async () => { await navigator.clipboard.writeText(snippet); copy.textContent = 'Copied'; setTimeout(() => copy.textContent = 'Copy', 1200); }}, 'Copy');
  info.replaceChildren(
    h('span', {class: 'tag'}, `${byId[category].title} · ${item.group}`), h('h2', {}, item.name), h('p', {}, item.description),
    ...(controls ? [controls] : []), h('p', {}, 'Use it in a storyboard:'), h('div', {class: 'snippet'}, h('code', {}, snippet), copy), h('span', {class: 'path'}, path));
  modal.showModal();
}
function closeModal() { modalCleanup(); modalCleanup = () => {}; stage.replaceChildren(); }
modal.addEventListener('close', () => { if (!modal.open) closeModal(); });   // the event is async; a new piece may already be open
modal.querySelector('.close').addEventListener('click', () => modal.close());
modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });

