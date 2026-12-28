const library = document.getElementById('library');
const finished = document.getElementById('finished');
const tally = document.getElementById('tally');
const status = document.getElementById('import-status');
const file = document.getElementById('import-file');
const files = document.getElementById('import-files');
const folder = document.getElementById('import-dir');

function row(video) {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.className = 'vid';
  const ready = video.state === 'ready';
  const assembleOpen = video.assemble && video.assembleState !== 'storyboard' && video.state !== 'ready';
  a.href = assembleOpen ? `/dashboard/assemble.html?project=${encodeURIComponent(video.name)}` : ready || video.state === 'storyboard' ? (video.state === 'storyboard' ? `/pipeline/storyboard/?project=${encodeURIComponent(video.name)}` : `/dashboard/video.html?project=${encodeURIComponent(video.name)}`) : '#';
  const thumb = document.createElement('img');
  thumb.className = 'thumb';
  thumb.alt = '';
  if (video.thumb) thumb.src = video.thumb;
  else thumb.hidden = true;
  const title = document.createElement('b');
  title.textContent = video.title || video.name;
  const small = document.createElement('small');
  const label = document.createElement('span');
  label.textContent = video.state === 'preparing' || video.state === 'scanning' || video.state === 'ordering' ? (video.state === 'ordering' ? 'Set clip order' : 'Working…') : video.state === 'script' ? 'Review the script' : video.state === 'storyboard' ? 'Approve the storyboard' : video.state === 'failed' ? (video.error || 'Could not prepare') : 'Open video';
  small.append(label);
  a.append(thumb, title, small);
  if (!ready && !assembleOpen && video.state !== 'storyboard' && video.state !== 'script' && video.state !== 'ordering') a.addEventListener('click', event => event.preventDefault());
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
  if (videos.some(video => video.state === 'preparing' || video.state === 'scanning')) setTimeout(load, 2000);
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

async function importOne(picked) {
  status.textContent = `Copying ${picked.name}…`;
  const response = await fetch('/api/import', {method: 'POST', headers: {'content-type': 'application/octet-stream', 'x-filename': picked.name}, body: picked});
  const body = await response.json().catch(() => ({}));
  status.textContent = response.ok ? `${picked.name} is in your library.` : (body.error || 'Could not import that video.');
}

async function importMany(list, title) {
  const clips = [...list].filter(item => /\.(mp4|mov|m4v|webm|mkv)$/i.test(item.name));
  if (!clips.length) { status.textContent = 'No videos in that selection.'; return; }
  if (clips.length === 1) return importOne(clips[0]);
  status.textContent = `Copying ${clips.length} clips…`;
  const started = await fetch('/api/assemble/start', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({title: title || 'clips'})});
  const job = await started.json().catch(() => ({}));
  if (!started.ok) { status.textContent = job.error || 'Could not start that import.'; return; }
  for (const clip of clips) {
    status.textContent = `Copying ${clip.name}…`;
    const response = await fetch(`/api/assemble/${job.project}/clip`, {method: 'POST', headers: {'content-type': 'application/octet-stream', 'x-filename': clip.webkitRelativePath || clip.name}, body: clip});
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      status.textContent = body.error || `Could not copy ${clip.name}.`;
      return;
    }
  }
  location.href = `/dashboard/assemble.html?project=${encodeURIComponent(job.project)}`;
}

document.getElementById('import-video').addEventListener('click', () => file.click());
document.getElementById('import-clips').addEventListener('click', () => files.click());
document.getElementById('import-folder').addEventListener('click', async () => {
  if (window.arveDesktop?.pickFolder) {
    const path = await window.arveDesktop.pickFolder();
    if (!path) return;
    const response = await fetch('/api/assemble/folder', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({path})});
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { status.textContent = body.error || 'Could not import that folder.'; return; }
    location.href = `/dashboard/assemble.html?project=${encodeURIComponent(body.project)}`;
    return;
  }
  folder.click();
});
file.addEventListener('change', async () => {
  const picked = file.files?.[0];
  if (!picked) return;
  await importOne(picked);
  file.value = '';
  load().catch(() => {});
});
files.addEventListener('change', async () => {
  await importMany(files.files || [], 'clips');
  files.value = '';
});
folder.addEventListener('change', async () => {
  const picked = [...(folder.files || [])];
  const title = picked[0]?.webkitRelativePath?.split('/')[0] || 'folder';
  await importMany(picked, title);
  folder.value = '';
});
load().catch(() => { library.replaceChildren(empty('Could not load your videos.')); });
