// Styles and their pieces, for the video page, the scene editor, and the timeline.
// Each style card shows a real preview of that look on this video.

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

function sampleTile(label, look) {
  const tile = document.createElement('div');
  tile.className = 'sample-tile';
  const bg = look?.look?.surface || look?.colors?.bg || '#1a1340';
  const ink = look?.look?.ink || look?.colors?.white || '#efeaff';
  const accent = look?.look?.accent || look?.colors?.signal || '#3dffa8';
  tile.style.background = bg;
  tile.style.color = ink;
  tile.style.boxShadow = `inset 0 -8px 0 ${accent}`;
  tile.textContent = label;
  return tile;
}

export async function mountEditPanel(root, {theme, project, onTheme, stylesOnly = false, phase = 'edit'} = {}) {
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
  root.replaceChildren(
    Object.assign(document.createElement('p'), {className: 'edit-label', textContent: stylesOnly || phase === 'style' ? 'Styles' : 'Effects and captions'}),
    hint,
    styleList,
    tabs,
    items,
  );

  async function drawStyles() {
    const looks = await Promise.all(themes.map(name => lookOf(name).then(look => [name, look])));
    styleList.replaceChildren(...looks.map(([name, look]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'style-choice' + (name === current ? ' on' : '');
      button.draggable = true;
      button.dataset.theme = name;
      const preview = sampleTile(look.title || name, look);
      preview.classList.add('style-sample');
      const img = document.createElement('img');
      img.alt = `${look.title || name} preview`;
      img.loading = 'lazy';
      img.src = `/api/arve/style-thumb?theme=${encodeURIComponent(name)}${project ? `&project=${encodeURIComponent(project)}` : ''}&v=look4`;
      img.addEventListener('error', () => { img.hidden = true; preview.hidden = false; });
      img.addEventListener('load', () => { preview.hidden = true; });
      const label = document.createElement('span');
      label.textContent = look.title || name;
      button.append(preview, img, label);
      button.addEventListener('click', () => {
        current = name;
        drawStyles();
        if (!(stylesOnly || phase === 'style')) drawItems();
        onTheme?.(name);
      });
      button.addEventListener('dragstart', event => {
        event.dataTransfer.setData('application/json', JSON.stringify({kind: 'style', theme: name, name: look.title || name}));
      });
      return button;
    }));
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

  async function drawItems() {
    const stylesOnlyNow = stylesOnly || phase === 'style';
    styleList.hidden = !stylesOnlyNow && false;
    if (stylesOnlyNow) {
      hint.textContent = 'Pick a style for the whole video, or drag it onto one scene.';
      tabs.replaceChildren();
      items.replaceChildren();
      styleList.hidden = false;
      return;
    }
    hint.textContent = 'Drag an effect or caption onto a scene, then render.';
    styleList.hidden = true;
    tabs.replaceChildren(...TABS.map(([id, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.setAttribute('aria-pressed', String(id === tab));
      button.addEventListener('click', () => { tab = id; drawItems(); });
      return button;
    }));
    const list = await catalog(tab);
    const look = await lookOf(current);
    items.replaceChildren(...list.map(item => {
      const piece = item.piece || `${tab}/${item.id}`;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'edit-item';
      card.draggable = true;
      card.dataset.piece = piece;
      card.dataset.theme = current;
      const tile = sampleTile(item.name || item.id, look);
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      if (tab === 'captions') img.src = `/api/arve/style-thumb?theme=${encodeURIComponent(current)}${project ? `&project=${encodeURIComponent(project)}` : ''}&v=look4`;
      else if (tab === 'effects') img.src = `/api/arve/effect-thumb?theme=${encodeURIComponent(current)}&id=${encodeURIComponent(item.id)}`;
      else img.src = `/api/arve/piece-thumb?theme=${encodeURIComponent(current)}&piece=${encodeURIComponent(piece)}`;
      img.addEventListener('error', () => { img.hidden = true; tile.hidden = false; });
      img.addEventListener('load', () => { tile.hidden = true; });
      const name = document.createElement('span');
      name.textContent = item.name || item.id;
      card.append(tile, img, name);
      card.addEventListener('dragstart', event => {
        event.dataTransfer.setData('application/json', JSON.stringify({piece, theme: current, name: item.name || item.id, kind: tab}));
      });
      return card;
    }));
  }

  await drawStyles();
  await drawItems();
  return {
    theme: () => current,
    setPhase: next => {
      phase = next;
      stylesOnly = next === 'style';
      root.querySelector('.edit-label').textContent = stylesOnly ? 'Styles' : 'Effects and captions';
      return Promise.all([drawStyles(), drawItems()]);
    },
  };
}
