// Styles and their pieces, for the video page and the scene editor.
// One style is selected. Its pieces sit in one row of tabs. Drag a piece onto a scene to apply it.

const TABS = [
  ['overlays', 'Overlays'],
  ['text', 'Text'],
  ['effects', 'Effects'],
  ['captions', 'Captions'],
  ['transitions', 'Transitions'],
  ['moments', 'Moments'],
];

export async function mountEditPanel(root, {theme, onTheme} = {}) {
  const themes = await (await fetch('/library/themes/index.json')).json();
  let current = themes.includes(theme) ? theme : themes[0];
  let tab = 'overlays';
  const styleList = document.createElement('div');
  styleList.className = 'style-list';
  const tabs = document.createElement('div');
  tabs.className = 'edit-tabs';
  const items = document.createElement('div');
  items.className = 'edit-items';
  root.replaceChildren(
    Object.assign(document.createElement('p'), {className: 'edit-label', textContent: 'Styles'}),
    styleList,
    tabs,
    items,
  );

  async function drawStyles() {
    styleList.replaceChildren(...themes.map(name => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'style-choice' + (name === current ? ' on' : '');
      button.textContent = name;
      button.addEventListener('click', () => {
        current = name;
        drawStyles();
        drawItems();
        onTheme?.(name);
      });
      return button;
    }));
  }

  async function catalog(id) {
    const base = id === 'moments' ? '/library/_shared/signature' : `/library/themes/${current}/${id}`;
    const response = await fetch(`${base}/catalog.json`);
    if (!response.ok) return [];
    const data = await response.json();
    return data.items || [];
  }

  async function drawItems() {
    tabs.replaceChildren(...TABS.map(([id, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.setAttribute('aria-pressed', String(id === tab));
      button.addEventListener('click', () => { tab = id; drawItems(); });
      return button;
    }));
    const list = await catalog(tab);
    items.replaceChildren(...list.map(item => {
      const piece = item.piece || `${tab}/${item.id}`;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'edit-item';
      card.draggable = true;
      card.dataset.piece = piece;
      card.dataset.theme = current;
      const img = document.createElement('img');
      img.alt = '';
      img.src = `/api/arve/piece-thumb?theme=${encodeURIComponent(current)}&piece=${encodeURIComponent(piece)}`;
      const name = document.createElement('span');
      name.textContent = item.name || item.id;
      card.append(img, name);
      card.addEventListener('dragstart', event => {
        event.dataTransfer.setData('application/json', JSON.stringify({piece, theme: current, name: item.name || item.id}));
      });
      return card;
    }));
    fitCompleteRows();
  }

  let fitting = false;
  function fitCompleteRows() {
    if (fitting) return;
    fitting = true;
    items.style.maxHeight = '';
    const cards = [...items.querySelectorAll('.edit-item')];
    if (!cards.length) { fitting = false; return; }
    const limit = root.getBoundingClientRect().bottom - 8;
    const rows = [];
    for (const card of cards) {
      const box = card.getBoundingClientRect();
      const row = rows.find(entry => Math.abs(entry.top - box.top) < 4);
      if (row) row.bottom = Math.max(row.bottom, box.bottom);
      else rows.push({top: box.top, bottom: box.bottom});
    }
    let fitBottom = 0;
    for (const row of rows) {
      if (row.bottom <= limit + 1) fitBottom = row.bottom;
      else break;
    }
    const top = items.getBoundingClientRect().top;
    if (fitBottom > top) items.style.maxHeight = `${Math.floor(fitBottom - top)}px`;
    fitting = false;
  }

  await drawStyles();
  await drawItems();
  fitCompleteRows();
  new ResizeObserver(() => fitCompleteRows()).observe(root);
  return {theme: () => current};
}
