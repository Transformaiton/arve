// Styles and their pieces, for the video page, the scene editor, and the timeline.
// Each card is a small looping preview. Only the cards on screen load first.

import {themeFilter} from '/pipeline/theme-grade.js';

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

function footageSrc(project) {
  return project ? `/projects/${project}/footage.mp4` : '/library/_shared/sample/clip.mp4';
}

function previewVideo(src, {filter = ''} = {}) {
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'none';
  video.dataset.src = src;
  if (filter) video.style.filter = filter;
  return video;
}

function loadVideo(video) {
  if (!video || video.getAttribute('src')) return;
  video.src = video.dataset.src;
  video.play().catch(() => {});
}

export async function mountEditPanel(root, {theme, project, onTheme, onReset, stylesOnly = false, phase = 'edit'} = {}) {
  const themes = await (await fetch('/library/themes/index.json')).json();
  let current = themes.includes(theme) ? theme : themes[0];
  let tab = 'effects';
  const styleList = document.createElement('div');
  styleList.className = 'style-list';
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
    styleList,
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
  }, {root: items.parentElement, rootMargin: '80px'});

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

  async function drawStyles() {
    loading.hidden = false;
    const looks = await Promise.all(themes.map(name => lookOf(name).then(look => [name, look])));
    styleList.replaceChildren(...looks.map(([name, look], index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'style-choice' + (name === current ? ' on' : '');
      button.draggable = true;
      button.dataset.theme = name;
      const video = previewVideo(footageSrc(project), {filter: themeFilter(name)});
      const label = document.createElement('span');
      label.textContent = look.title || name;
      button.append(video, label);
      button.addEventListener('click', () => {
        current = name;
        drawStyles();
        if (!(stylesOnly || phase === 'style')) drawItems();
        onTheme?.(name);
      });
      button.addEventListener('dblclick', event => {
        event.preventDefault();
        const big = previewVideo(footageSrc(project), {filter: themeFilter(name)});
        big.controls = true;
        loadVideo(big);
        openPreview(look.title || name, big);
      });
      button.addEventListener('dragstart', event => {
        event.dataTransfer.setData('application/json', JSON.stringify({kind: 'style', theme: name, name: look.title || name}));
        event.dataTransfer.setData('text/plain', name);
      });
      if (index < 3) loadVideo(video);
      return button;
    }));
    watchCards(styleList);
    loading.hidden = true;
  }

  async function catalog(id) {
    const base = `/library/themes/${current}/${id}`;
    const response = await fetch(`${base}/catalog.json`);
    if (!response.ok) {
      const parent = (await lookOf(current)).extends;
      if (!parent) return [];
      const again = await fetch(`/library/themes/${parent}/${id}/catalog.json`);
      if (!again.ok) return [];
      return (await again.json()).items || [];
    }
    const data = await response.json();
    return data.items || [];
  }

  function itemPreview(item, kind) {
    if ((kind === 'effects' || kind === 'transitions') && item.src) {
      return previewVideo(`/library/themes/${current}/${kind}/${item.src}`);
    }
    const video = previewVideo(footageSrc(project), {filter: themeFilter(current)});
    return video;
  }

  async function drawItems() {
    const stylesOnlyNow = stylesOnly || phase === 'style';
    if (stylesOnlyNow) {
      hint.textContent = 'Pick a style, or drag one onto a scene. You can change it later.';
      tabs.replaceChildren();
      items.replaceChildren();
      styleList.hidden = false;
      loading.hidden = true;
      return;
    }
    hint.textContent = 'Drag an effect, caption, overlay, or transition onto a scene. Double-click to preview it large.';
    styleList.hidden = false;
    loading.hidden = false;
    loading.textContent = 'LOADING';
    tabs.replaceChildren(...TABS.map(([id, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.setAttribute('aria-pressed', String(id === tab));
      button.addEventListener('click', () => { tab = id; drawItems(); });
      return button;
    }));
    const list = await catalog(tab);
    items.replaceChildren(...list.map((item, index) => {
      const piece = item.piece || `${tab}/${item.id}`;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'edit-item';
      card.draggable = true;
      card.dataset.piece = piece;
      card.dataset.theme = current;
      const video = itemPreview(item, tab);
      const name = document.createElement('span');
      name.textContent = item.name || item.id;
      card.append(video, name);
      card.addEventListener('dragstart', event => {
        event.dataTransfer.setData('application/json', JSON.stringify({piece, theme: current, name: item.name || item.id, kind: tab, id: item.id}));
        event.dataTransfer.setData('text/plain', piece);
      });
      card.addEventListener('dblclick', event => {
        event.preventDefault();
        const big = itemPreview(item, tab);
        big.controls = true;
        loadVideo(big);
        openPreview(item.name || item.id, big);
      });
      if (index < 3) loadVideo(video);
      return card;
    }));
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
