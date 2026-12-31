// Styles and their pieces, for the video page, the scene editor, and the timeline.
// The top picker shows one prepared style preview. Effects and the other tabs sit under it.

const TABS = [
  ['effects', 'Effects'],
  ['captions', 'Captions'],
  ['overlays', 'Overlays'],
  ['text', 'Text'],
  ['transitions', 'Transitions'],
];

function lookOf(theme) {
  return fetch(`/library/themes/${theme}/theme.json`).then(r => r.ok ? r.json() : {}).catch(() => ({}));
}

function previewVideo(src) {
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'none';
  video.dataset.src = src;
  return video;
}

function loadVideo(video) {
  if (!video || video.getAttribute('src')) return;
  video.src = video.dataset.src;
  video.play().catch(() => {});
}

function wrapPreview(video) {
  const media = document.createElement('div');
  media.className = 'thumb-media';
  const wait = document.createElement('div');
  wait.className = 'media-wait';
  wait.textContent = 'LOADING';
  media.append(video, wait);
  const ready = () => { if (video.readyState >= 2 && video.videoWidth > 0) wait.hidden = true; };
  video.addEventListener('loadeddata', ready);
  video.addEventListener('playing', ready);
  video.addEventListener('error', () => {
    wait.hidden = false;
    wait.textContent = 'LOADING';
    video.style.opacity = '0';
    const tries = Number(video.dataset.tries || 0);
    if (tries >= 4) return;
    video.dataset.tries = String(tries + 1);
    setTimeout(() => {
      const src = video.dataset.src;
      video.removeAttribute('src');
      video.src = src;
      video.play().catch(() => {});
    }, 1200);
  });
  video.style.opacity = '0';
  const show = () => { if (video.readyState >= 2 && video.videoWidth > 0) video.style.opacity = '1'; };
  video.addEventListener('loadeddata', show);
  video.addEventListener('playing', show);
  return media;
}

async function clipSrc(theme, kind, item) {
  if (item.src) {
    const local = `/library/themes/${theme}/${kind}/${item.src}`;
    const hit = await fetch(local, {method: 'HEAD'}).then(r => r.ok).catch(() => false);
    if (hit) return local;
    const parent = (await lookOf(theme)).extends;
    if (parent) return `/library/themes/${parent}/${kind}/${item.src}`;
    return local;
  }
  const piece = item.piece || `${kind}/${item.id}`;
  return `/api/arve/piece-preview?theme=${encodeURIComponent(theme)}&piece=${encodeURIComponent(piece)}`;
}

export async function mountEditPanel(root, {theme, project, onTheme, onReset, stylesOnly = false, phase = 'edit'} = {}) {
  const themes = await (await fetch('/library/themes/index.json')).json();
  let current = themes.includes(theme) ? theme : themes[0];
  let index = Math.max(0, themes.indexOf(current));
  let tab = 'effects';
  let drawGen = 0;
  const catalogCache = new Map();
  const picker = document.createElement('div');
  picker.className = 'style-picker';
  const tabs = document.createElement('div');
  tabs.className = 'edit-tabs';
  const items = document.createElement('div');
  items.className = 'edit-items';
  const hint = document.createElement('p');
  hint.className = 'edit-hint';
  const loading = document.createElement('p');
  loading.className = 'edit-loading';
  loading.textContent = 'LOADING';
  const actions = document.createElement('div');
  actions.className = 'edit-actions';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'edit-reset';
  reset.textContent = 'Reset';
  reset.title = 'Take the style off and start this video over';
  reset.addEventListener('click', () => onReset?.());
  actions.append(reset);
  root.replaceChildren(
    Object.assign(document.createElement('p'), {className: 'edit-label', textContent: 'Styles'}),
    hint,
    actions,
    picker,
    tabs,
    loading,
    items,
  );

  const io = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const video = entry.target.querySelector('video');
      if (!video) continue;
      if (entry.isIntersecting) loadVideo(video);
      else video.pause();
    }
  }, {root, rootMargin: '80px'});

  function watchCards(host) {
    for (const card of host.querySelectorAll('.style-choice, .edit-item')) io.observe(card);
  }

  function openPreview(title, node) {
    let dialog = document.getElementById('piece-preview');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'piece-preview';
      dialog.innerHTML = '<button type="button" class="close" aria-label="Close">×</button><div class="piece-preview-body"></div>';
      dialog.querySelector('.close').addEventListener('click', () => dialog.close());
      dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
      document.body.append(dialog);
    }
    const body = dialog.querySelector('.piece-preview-body');
    body.replaceChildren(Object.assign(document.createElement('b'), {textContent: title}), node);
    dialog.showModal();
    node.querySelector?.('video')?.play?.();
    if (node.tagName === 'VIDEO') node.play().catch(() => {});
  }

  async function catalog(id) {
    const key = `${current}:${id}`;
    if (catalogCache.has(key)) return catalogCache.get(key).map(item => ({...item}));
    const base = `/library/themes/${current}/${id}`;
    const response = await fetch(`${base}/catalog.json`);
    let own = [];
    if (response.ok) own = (await response.json()).items || [];
    else {
      const parent = (await lookOf(current)).extends;
      if (parent) {
        const again = await fetch(`/library/themes/${parent}/${id}/catalog.json`);
        if (again.ok) own = (await again.json()).items || [];
      }
    }
    if (id === 'overlays' || id === 'text' || id === 'd3' || id === 'three') {
      const shared = await fetch(`/library/_shared/common/${id}/catalog.json`).then(r => r.ok ? r.json() : {items: []}).catch(() => ({items: []}));
      const have = new Set(own.map(item => item.piece || `${id}/${item.id}`));
      own.push(...(shared.items || []).filter(item => !have.has(item.piece || `${id}/${item.id}`)));
    }
    catalogCache.set(key, own);
    return own.map(item => ({...item}));
  }

  async function tabsForTheme() {
    const look = await lookOf(current);
    const wanted = [
      ['effects', 'Effects'],
      ['captions', 'Captions'],
      ['overlays', 'Overlays'],
      ['text', 'Text'],
      ['panels', 'Panels'],
      ['transitions', 'Transitions'],
    ];
    const found = [];
    for (const [id, label] of wanted) {
      const items = await catalog(id);
      if (items.length) found.push([id, label, items]);
    }
    if (!found.some(([id]) => id === tab)) tab = found[0]?.[0] || 'effects';
    return found;
  }

  async function drawStyles() {
    loading.hidden = false;
    const name = themes[index];
    current = name;
    const look = await lookOf(name);
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'style-arrow';
    prev.textContent = '‹';
    prev.setAttribute('aria-label', 'Previous style');
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'style-arrow';
    next.textContent = '›';
    next.setAttribute('aria-label', 'Next style');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'style-choice on';
    button.draggable = true;
    button.dataset.theme = name;
    const video = previewVideo(`/api/arve/style-preview?theme=${encodeURIComponent(name)}`);
    const label = document.createElement('span');
    label.textContent = look.title || name;
    button.append(wrapPreview(video), label);
    const apply = () => onTheme?.(name);
    button.addEventListener('click', apply);
    button.addEventListener('dblclick', event => {
      event.preventDefault();
      const big = previewVideo(`/api/arve/style-preview?theme=${encodeURIComponent(name)}`);
      big.controls = true;
      loadVideo(big);
      openPreview(look.title || name, big);
    });
    button.addEventListener('dragstart', event => {
      event.dataTransfer.setData('application/json', JSON.stringify({kind: 'style', theme: name, name: look.title || name}));
      event.dataTransfer.setData('text/plain', name);
    });
    const step = delta => {
      index = (index + delta + themes.length) % themes.length;
      drawStyles().then(() => drawItems()).then(() => onTheme?.(themes[index]));
    };
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    picker.replaceChildren(prev, button, next);
    loadVideo(video);
    watchCards(picker);
    loading.hidden = true;
  }

  async function drawItems() {
    hint.textContent = 'Pick a style with the arrows, click it, then open Effects, Captions, or Overlays under it.';
    loading.hidden = false;
    loading.textContent = 'LOADING';
    const gen = ++drawGen;
    const available = await tabsForTheme();
    if (gen !== drawGen) return;
    tabs.replaceChildren(...available.map(([id, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.setAttribute('aria-pressed', String(id === tab));
      button.addEventListener('click', () => { tab = id; drawItems(); });
      return button;
    }));
    const list = available.find(([id]) => id === tab)?.[2] || [];
    const cards = [];
    for (const [itemIndex, item] of list.entries()) {
      const piece = item.piece || `${tab}/${item.id}`;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'edit-item';
      card.draggable = true;
      card.dataset.piece = piece;
      card.dataset.theme = current;
      const src = tab === 'captions'
        ? `/api/arve/piece-preview?theme=${encodeURIComponent(current)}&piece=${encodeURIComponent(`captions/${item.id}`)}`
        : await clipSrc(current, tab, item);
      const video = previewVideo(src);
      const name = document.createElement('span');
      name.textContent = item.name || item.id;
      card.append(wrapPreview(video), name);
      card.addEventListener('dragstart', event => {
        event.dataTransfer.setData('application/json', JSON.stringify({piece, theme: current, name: item.name || item.id, kind: tab, id: item.id}));
        event.dataTransfer.setData('text/plain', piece);
      });
      card.addEventListener('dblclick', event => {
        event.preventDefault();
        const big = previewVideo(src);
        big.controls = true;
        loadVideo(big);
        openPreview(item.name || item.id, big);
      });
      if (itemIndex < 3) loadVideo(video);
      cards.push(card);
    }
    if (gen !== drawGen) return;
    items.replaceChildren(...cards);
    watchCards(items);
    loading.hidden = true;
    const later = [...items.querySelectorAll('video')].slice(3);
    let i = 0;
    const tick = () => {
      const video = later[i++];
      if (!video) return;
      loadVideo(video);
      setTimeout(tick, 180);
    };
    setTimeout(tick, 400);
  }

  await drawStyles();
  await drawItems();
  return {
    theme: () => current,
    setPhase: next => {
      phase = next;
      stylesOnly = next === 'style';
      root.querySelector('.edit-label').textContent = 'Styles';
      return Promise.all([drawStyles(), drawItems()]);
    },
  };
}
