const $ = id => document.getElementById(id);
const videos = $('videos');
const timeline = $('timeline');
let chosen = null;
let catalog = {themes: [], learned: []};

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter(child => child != null && child !== false));
  return el;
}

function styleValue() {
  const value = $('style').value;
  if (!value || value.startsWith('theme:')) return {theme: value.slice(6) || $('theme').value || 'modern', style: ''};
  return {theme: $('theme').value || 'modern', style: value};
}

async function load() {
  const [media, styles] = await Promise.all([
    fetch('/api/arve/videos').then(r => r.json()),
    fetch('/api/arve/styles').then(r => r.json()),
  ]);
  catalog = styles;
  $('folders').textContent = `Looking in: ${media.folders.join(' · ')}`;
  const style = $('style');
  const theme = $('theme');
  const previousStyle = style.value;
  const previousTheme = theme.value;
  theme.replaceChildren(...styles.themes.map(item => h('option', {value: item.id}, item.title)));
  style.replaceChildren(
    h('option', {value: ''}, 'Use the look only'),
    ...styles.learned.map(item => h('option', {value: item.id}, item.title)),
    ...styles.themes.map(item => h('option', {value: `theme:${item.id}`}, item.title)),
  );
  if ([...theme.options].some(option => option.value === previousTheme)) theme.value = previousTheme;
  if ([...style.options].some(option => option.value === previousStyle)) style.value = previousStyle;
  videos.replaceChildren(...(media.videos.length ? media.videos.map(card) : [h('p', {}, 'No videos yet. Import one, or put files in your Videos folder.')]));
}

function card(video) {
  const node = h('article', {draggable: 'true'},
    h('b', {}, video.name),
    h('small', {}, `${(video.bytes / 1e6).toFixed(1)} MB`),
    h('div', {class: 'actions'},
      h('button', {type: 'button', class: 'primary', onclick: () => openVideo(video.path)}, 'Open on timeline'),
      h('button', {type: 'button', onclick: () => edit(video.path)}, 'Edit it for me'),
    ),
  );
  node.addEventListener('dragstart', event => {
    chosen = video.path;
    event.dataTransfer.setData('text/plain', `arve-video:${video.path}`);
    event.dataTransfer.effectAllowed = 'copy';
  });
  return node;
}

async function openVideo(path) {
  const {theme, style} = styleValue();
  const response = await fetch('/api/arve/videos/open', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({path, theme, style})});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { $('job').textContent = body.error || 'Could not open that video.'; return; }
  location.href = body.url;
}

async function edit(path) {
  const {theme, style} = styleValue();
  $('job').textContent = 'Starting the edit…';
  const response = await fetch('/api/arve/edit', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({path, theme, style})});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { $('job').textContent = body.error || 'Could not start. Connect Claude, Codex, or Grok in Settings.'; return; }
  if (body.url) setTimeout(() => { location.href = body.url; }, 600);
  poll('edit');
}

function poll(id) {
  const timer = setInterval(async () => {
    const job = await (await fetch(`/api/arve/jobs?id=${id}`)).json();
    $('job').textContent = (job.log || []).slice(-2).join(' · ') || (job.running ? 'Working…' : '');
    if (!job.running) {
      clearInterval(timer);
      $('job').textContent = job.code === 0 ? 'Done.' : ((job.log || []).at(-1) || 'Stopped.');
      if (id === 'style') load().catch(error => { $('job').textContent = error.message; });
    }
  }, 1500);
}

async function pickedPath(kind) {
  try {
    if (kind === 'folder') return await window.arveDesktop?.pickFolder?.();
    return await window.arveDesktop?.pickVideo?.();
  } catch { return null; }
}

$('import').addEventListener('click', async () => {
  const path = await pickedPath('video');
  if (!path) { $('job').textContent = 'In the app, Import opens your files. In a browser, drop is not available yet.'; return; }
  const response = await fetch('/api/arve/videos/import', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({path})});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { $('job').textContent = body.error || 'Import failed.'; return; }
  await load();
});

$('add-folder').addEventListener('click', async () => {
  const path = await pickedPath('folder');
  if (!path) { $('job').textContent = 'Choose a folder in the app window.'; return; }
  const response = await fetch('/api/arve/videos/folders', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({path})});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { $('job').textContent = body.error || 'Could not add that folder.'; return; }
  await load();
});

timeline.addEventListener('dragover', event => { event.preventDefault(); timeline.classList.add('hot'); });
timeline.addEventListener('dragleave', () => timeline.classList.remove('hot'));
timeline.addEventListener('drop', event => {
  event.preventDefault();
  timeline.classList.remove('hot');
  const raw = event.dataTransfer.getData('text/plain') || '';
  const path = raw.startsWith('arve-video:') ? raw.slice('arve-video:'.length) : chosen;
  if (path) openVideo(path);
});

$('learn-form').addEventListener('submit', async event => {
  event.preventDefault();
  const url = $('learn-url').value.trim();
  const name = $('learn-name').value.trim();
  const cookies = $('learn-browser').value;
  $('job').textContent = 'Learning that style… this can take a few minutes.';
  const response = await fetch('/api/arve/styles/import', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({url, name, cookies})});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { $('job').textContent = body.error || 'Could not start.'; return; }
  poll('style');
});

load().catch(error => { $('job').textContent = error.message; });
