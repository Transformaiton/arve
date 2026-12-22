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
  a.href = ready ? `/dashboard/video.html?project=${encodeURIComponent(video.name)}` : '#';
  const thumb = document.createElement('img');
  thumb.className = 'thumb';
  thumb.alt = '';
  if (video.thumb) thumb.src = video.thumb;
  else thumb.hidden = true;
  const title = document.createElement('b');
  title.textContent = video.title || video.name;
  const small = document.createElement('small');
  const label = document.createElement('span');
  label.textContent = video.state === 'preparing' ? 'Preparing…' : video.state === 'failed' ? (video.error || 'Could not prepare') : 'Open video';
  small.append(label);
  a.append(thumb, title, small);
  if (!ready) a.addEventListener('click', event => event.preventDefault());
  li.append(a);
  return li;
}

function finishedRow(item) {
  const li = document.createElement('li');
  li.className = 'play-card';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'vid';
  const thumb = document.createElement('img');
  thumb.className = 'thumb';
  thumb.alt = '';
  thumb.src = item.thumb || '';
  if (!item.thumb) thumb.hidden = true;
  const caption = document.createElement('b');
  caption.textContent = item.title;
  const hint = document.createElement('small');
  hint.textContent = 'Play';
  button.append(thumb, caption, hint);
  button.addEventListener('click', () => {
    const video = document.createElement('video');
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.src = '/' + item.file;
    li.replaceChildren(video, caption);
  });
  li.append(button);
  return li;
}

async function load() {
  const data = await (await fetch('/api/library')).json();
  const videos = data.videos || [];
  tally.textContent = videos.length ? `${videos.length} in the library` : 'No videos yet. Press Import video.';
  library.replaceChildren(...(videos.length ? videos.map(row) : [empty('No videos yet. Press Import video.')]));
  finished.replaceChildren(...(data.finished?.length ? data.finished.map(finishedRow) : [empty('Nothing finished yet.')]));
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
