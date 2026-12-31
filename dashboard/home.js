const library = document.getElementById('library');
const finished = document.getElementById('finished');
const tally = document.getElementById('tally');
const status = document.getElementById('import-status');
const file = document.getElementById('import-file');

function timelineHref(name) {
  return `/pipeline/review/?project=${encodeURIComponent(name)}`;
}

function row(video) {
  const li = document.createElement('li');
  li.className = 'vid-card';
  const a = document.createElement('a');
  a.className = 'vid';
  const ready = video.state === 'ready' || video.state === 'preparing' || video.state === 'imported';
  a.href = ready ? timelineHref(video.name) : '#';
  const thumb = document.createElement('img');
  thumb.className = 'thumb';
  thumb.alt = '';
  if (video.thumb) thumb.src = video.thumb;
  else thumb.hidden = true;
  const title = document.createElement('b');
  title.textContent = video.title || video.name;
  title.title = video.title || video.name;
  const small = document.createElement('small');
  const label = document.createElement('span');
  label.textContent = video.state === 'preparing' ? (video.step || 'Learning the video…') : video.state === 'failed' ? (video.error || 'Could not prepare') : 'Open timeline';
  small.append(label);
  const pick = document.createElement('input');
  pick.type = 'checkbox';
  pick.className = 'vid-pick';
  pick.dataset.project = video.name;
  pick.addEventListener('click', event => event.stopPropagation());
  a.append(pick, thumb, title, small);
  if (!ready) a.addEventListener('click', event => event.preventDefault());
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'vid-delete';
  remove.textContent = 'Delete';
  remove.addEventListener('click', async event => {
    event.preventDefault();
    event.stopPropagation();
    if (!confirm(`Delete ${video.title || video.name}?`)) return;
    const response = await fetch(`/api/library/${encodeURIComponent(video.name)}`, {method: 'DELETE'});
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { status.textContent = body.error || 'Could not delete that video.'; return; }
    load().catch(() => {});
  });
  li.append(a, remove);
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
  caption.title = item.title;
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
  if (item.project) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'vid-delete';
    remove.textContent = 'Delete';
    remove.addEventListener('click', async event => {
      event.preventDefault();
      event.stopPropagation();
      if (!confirm(`Delete ${item.title}?`)) return;
      const response = await fetch(`/api/library/${encodeURIComponent(item.project)}`, {method: 'DELETE'});
      if (response.ok) load().catch(() => {});
    });
    li.append(remove);
  }
  return li;
}

async function load() {
  const data = await (await fetch('/api/library')).json();
  const videos = data.videos || [];
  tally.textContent = videos.length ? `${videos.length} in the library` : 'No videos yet. Press Import video.';
  library.replaceChildren(...(videos.length ? videos.map(row) : [empty('No videos yet. Press Import video.')]));
  finished.replaceChildren(...(data.finished?.length ? data.finished.map(finishedRow) : [empty('Nothing finished yet.')]));
  if (videos.some(video => video.state === 'preparing')) setTimeout(load, 1500);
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
  const picked = [...(file.files || [])];
  if (!picked.length) return;
  status.textContent = 'LOADING';
  let last = null;
  for (const item of picked) {
    status.textContent = `Copying ${item.name}…`;
    const response = await fetch('/api/import', {method: 'POST', headers: {'content-type': 'application/octet-stream', 'x-filename': item.name}, body: item});
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { status.textContent = body.error || `Could not import ${item.name}.`; file.value = ''; return; }
    last = body;
  }
  file.value = '';
  status.textContent = picked.length === 1 ? `${picked[0].name} is in your library.` : `${picked.length} videos are in your library. Select them and press Merge selected.`;
  if (picked.length === 1 && last?.project) location.href = timelineHref(last.project);
  else load().catch(() => {});
});
document.getElementById('merge-videos')?.addEventListener('click', async () => {
  const projects = [...document.querySelectorAll('.vid-pick:checked')].map(box => box.dataset.project);
  if (projects.length < 2) { status.textContent = 'Select at least two videos, then press Merge selected.'; return; }
  status.textContent = 'LOADING';
  const response = await fetch('/api/library/merge', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({projects})});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { status.textContent = body.error || 'Could not merge those videos.'; return; }
  if (body.project) location.href = timelineHref(body.project);
});
load().catch(() => { library.replaceChildren(empty('Could not load your videos.')); });
