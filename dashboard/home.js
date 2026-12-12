const library = document.getElementById('library');
const finished = document.getElementById('finished');
const tally = document.getElementById('tally');
const status = document.getElementById('import-status');
const file = document.getElementById('import-file');

function row(video) {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.className = 'vid';
  const ready = video.state === 'ready';
  a.href = ready ? `/pipeline/storyboard/?project=${video.name}` : '#';
  const title = document.createElement('b');
  title.textContent = video.title || video.name;
  const small = document.createElement('small');
  const label = document.createElement('span');
  label.textContent = video.state === 'preparing' ? 'Preparing…' : video.state === 'failed' ? (video.error || 'Could not prepare') : 'Open in the editor';
  small.append(label);
  a.append(title, small);
  if (!ready) a.addEventListener('click', event => event.preventDefault());
  li.append(a);
  if (ready) {
    const bar = document.createElement('div');
    bar.className = 'edit-bar';
    const select = document.createElement('select');
    select.setAttribute('aria-label', `Editing style for ${video.title || video.name}`);
    for (const name of ['modern', 'glass', 'gta6', 'editorial', 'minimal']) {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      if (video.theme === name) option.selected = true;
      select.append(option);
    }
    const render = document.createElement('button');
    render.type = 'button';
    render.className = 'arve-btn';
    render.textContent = 'Render';
    render.addEventListener('click', async () => {
      render.disabled = true;
      render.textContent = 'Rendering…';
      await fetch(`/api/projects/${video.name}/theme`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({theme: select.value})});
      const response = await fetch(`/api/projects/${video.name}/render`, {method: 'POST'});
      const body = await response.json().catch(() => ({}));
      render.textContent = response.ok ? 'Rendering in the background' : (body.error || 'Could not start');
    });
    bar.append(select, render);
    li.append(bar);
  }
  return li;
}

function finishedRow(item) {
  const li = document.createElement('li');
  const video = document.createElement('video');
  video.controls = true;
  video.preload = 'none';
  video.src = '/' + item.file;
  video.setAttribute('playsinline', '');
  const caption = document.createElement('b');
  caption.textContent = item.title;
  li.append(caption, video);
  return li;
}

async function load() {
  const data = await (await fetch('/api/library')).json();
  const videos = data.videos || [];
  tally.textContent = videos.length ? `${videos.length} imported` : 'No videos yet. Press Import video.';
  library.replaceChildren(...(videos.length ? videos.map(row) : [empty('No videos yet. Press Import video.')]));
  finished.replaceChildren(...(data.finished?.length ? data.finished.map(finishedRow) : [empty('Nothing finished yet. A showcase reel will be added later.')]));
  if (videos.some(video => video.state === 'preparing')) setTimeout(load, 2000);
}

function empty(text) {
  const li = document.createElement('li');
  li.className = 'empty';
  li.textContent = text;
  return li;
}

document.getElementById('generate')?.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const statusLine = document.getElementById('generate-status');
  const data = Object.fromEntries(new FormData(form));
  statusLine.textContent = 'Sending…';
  const response = await fetch('/api/arve/engines/generate', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(data)});
  const body = await response.json().catch(() => ({}));
  statusLine.textContent = response.ok
    ? `${body.label || 'Clip'} (${body.priceLabel || ''}) is queued in ${body.project}. It appears under Finished videos when the file is ready.`
    : (body.error || 'Could not generate that clip.');
  if (response.ok) load().catch(() => {});
});

document.getElementById('import-video').addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const picked = file.files?.[0];
  if (!picked) return;
  status.textContent = `Copying ${picked.name}…`;
  const response = await fetch('/api/import', {method: 'POST', headers: {'content-type': 'application/octet-stream', 'x-filename': picked.name}, body: picked});
  const body = await response.json().catch(() => ({}));
  status.textContent = response.ok ? `${picked.name} is in your library.` : (body.error || 'Could not import that video.');
  file.value = '';
  load().catch(() => {});
});
load().catch(() => { library.replaceChildren(empty('Could not load your videos.')); });
