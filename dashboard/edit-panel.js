// Styles and their pieces, for the video page, the scene editor, and the timeline.
// Browsing a style only shows its sample video. Nothing is applied to the imported video here.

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
  if (!video) return;
  if (!video.getAttribute('src')) video.src = video.dataset.src;
  video.play().catch(() => {});
}

function wrapPreview(video) {
  const media = document.createElement('div');
  media.className = 'thumb-media';
  const wait = document.createElement('div');
  wait.className = 'media-wait';
  wait.textContent = 'LOADING';
  media.append(video, wait);
  const ready = () => {
    if (video.readyState >= 2 && video.videoWidth > 0) {
      wait.hidden = true;
      video.style.opacity = '1';
    }
  };
  video.addEventListener('loadeddata', ready);
  video.addEventListener('playing', ready);
  video.addEventListener('error', () => {
    wait.hidden = false;
    wait.textContent = 'LOADING';
    video.style.opacity = '0';
    const tries = Number(video.dataset.tries || 0);
    video.dataset.tries = String(tries + 1);
    setTimeout(() => {
      const src = video.dataset.src;
      video.removeAttribute('src');
      video.src = src;
      video.play().catch(() => {});
    }, Math.min(12000, 1600 + tries * 700));
  });
  video.style.opacity = '0';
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

export async function mountEditPanel(root, {theme, project, onApplyAll, onReset, stylesOnly = false, phase = 'edit'} = {}) {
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
  const applyAll = document.createElement('button');
  applyAll.type = 'button';
  applyAll.className = 'edit-apply';
  applyAll.textContent = 'APPLY ALL';
  applyAll.title = 'Put this style on the whole video. It is rendered only after you click Render.';
  applyAll.addEventListener('click', () => onApplyAll?.(themes[index]));
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'edit-reset';
  reset.textContent = 'Reset';
  reset.title = 'Take the draft style off this video';
  reset.addEventListener('click', () => onReset?.());
  actions.append(applyAll, reset);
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
      const list = await catalog(id);
      if (list.length) found.push([id, label, list]);
    }
    if (!found.some(([id]) => id === tab)) tab = found[0]?.[0] || 'effects';
    return found;
  }

  function warmOtherStyles() {
    for (const name of themes) {
      if (name === current) continue;
      fetch(`/api/arve/style-preview?theme=${encodeURIComponent(name)}&v=look8`).catch(() => {});
    }
  }

  async function drawStyles() {
    loading.hidden = false;
    const looks = await Promise.all(themes.map(async name => ({name, look: await lookOf(name)})));
    const cards = looks.map(({name, look}, itemIndex) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'style-choice' + (name === current ? ' on' : '');
      button.draggable = true;
      button.dataset.theme = name;
      const video = previewVideo(`/api/arve/style-preview?theme=${encodeURIComponent(name)}&v=look8`);
      const label = document.createElement('span');
      label.textContent = look.title || name;
      button.append(wrapPreview(video), label);
      button.addEventListener('click', () => {
        current = name;
        index = itemIndex;
        for (const card of picker.querySelectorAll('.style-choice')) card.classList.toggle('on', card.dataset.theme === name);
        drawItems();
      });
      button.addEventListener('dblclick', event => {
        event.preventDefault();
        const big = previewVideo(`/api/arve/style-preview?theme=${encodeURIComponent(name)}&v=look8`);
        big.controls = true;
        loadVideo(big);
        openPreview(look.title || name, big);
      });
      button.addEventListener('dragstart', event => {
        event.dataTransfer.setData('application/json', JSON.stringify({kind: 'style', theme: name, name: look.title || name}));
        event.dataTransfer.setData('text/plain', name);
      });
      if (itemIndex < 3) loadVideo(video);
      return button;
    });
    picker.replaceChildren(...cards);
    watchCards(picker);
    loading.hidden = true;
    const later = [...picker.querySelectorAll('video')].slice(3);
    let next = 0;
    const tick = () => {
      const video = later[next++];
      if (!video) return;
      loadVideo(video);
      setTimeout(tick, 220);
    };
    setTimeout(tick, 350);
  }

  async function drawItems() {
    hint.textContent = 'Drag a style or an item onto the whole video or one scene. Then click Render.';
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
      const raw = tab === 'captions'
        ? `/api/arve/piece-preview?theme=${encodeURIComponent(current)}&piece=${encodeURIComponent(`captions/${item.id}`)}`
        : await clipSrc(current, tab, item);
      const src = `${raw}${raw.includes('?') ? '&' : '?'}v=look8`;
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
    setTimeout(warmOtherStyles, 800);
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
