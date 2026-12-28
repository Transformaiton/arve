const project = new URLSearchParams(location.search).get('project');
const status = document.getElementById('status');
const clipsEl = document.getElementById('clips');
const scriptEl = document.getElementById('script');
let state = null;
let dragId = null;

const secs = value => {
  const n = Math.max(0, Number(value) || 0);
  const m = Math.floor(n / 60), s = Math.round(n % 60);
  return m ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
};

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(body.error || 'That step failed.');
  return body;
}

function paintLengths() {
  const length = state.length || 'keep';
  for (const button of document.querySelectorAll('#lengths button')) {
    button.classList.toggle('on', button.dataset.length === length);
  }
  const typed = document.getElementById('length-typed');
  if (typed && document.activeElement !== typed) typed.value = ['keep', '30m', '5m'].includes(length) ? '' : length;
}

function paintClips() {
  clipsEl.replaceChildren(...(state.clips || []).map((clip, index) => {
    const li = document.createElement('li');
    li.draggable = true;
    li.dataset.id = clip.id;
    const num = document.createElement('span');
    num.textContent = String(index + 1);
    const img = document.createElement('img');
    img.alt = '';
    img.src = `/api/assemble/${project}/thumb?clip=${encodeURIComponent(clip.id)}`;
    const text = document.createElement('div');
    const name = document.createElement('b');
    name.textContent = clip.name;
    const meta = document.createElement('small');
    meta.textContent = secs(clip.duration);
    text.append(name, meta);
    li.append(num, img, text);
    li.addEventListener('dragstart', () => { dragId = clip.id; });
    li.addEventListener('dragover', event => { event.preventDefault(); li.classList.add('over'); });
    li.addEventListener('dragleave', () => li.classList.remove('over'));
    li.addEventListener('drop', async event => {
      event.preventDefault();
      li.classList.remove('over');
      if (!dragId || dragId === clip.id) return;
      const order = state.clips.map(item => item.id).filter(id => id !== dragId);
      order.splice(order.indexOf(clip.id), 0, dragId);
      state = await api(`/api/assemble/${project}/order`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({order})});
      paint();
    });
    return li;
  }));
}

function paintScript() {
  const script = state.script;
  const step = document.getElementById('script-step');
  if (!script) { step.hidden = true; return; }
  step.hidden = false;
  document.getElementById('script-meta').textContent = `${script.lines.filter(line => line.keep).length} lines kept · about ${secs(script.duration?.kept)} after the cut · source ${secs(script.duration?.source)}`;
  scriptEl.replaceChildren(...script.lines.map(line => {
    const li = document.createElement('li');
    if (!line.keep) li.classList.add('drop');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = line.keep;
    box.addEventListener('change', async () => {
      line.keep = box.checked;
      state.script = await api(`/api/assemble/${project}/script`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({lines: script.lines})});
      paintScript();
    });
    const text = document.createElement('div');
    text.append(document.createTextNode(line.text || ''));
    const meta = document.createElement('small');
    meta.textContent = `${secs(line.start)}–${secs(line.end)}${line.reason ? ` · removed: ${line.reason}` : ''}`;
    text.append(meta);
    li.append(box, text);
    return li;
  }));
}

function paint() {
  document.getElementById('title').textContent = state.title || project;
  document.getElementById('tally').textContent = `${state.clips?.length || 0} clips · ${secs(state.duration)} before the edit`;
  paintClips();
  paintLengths();
  document.getElementById('theme').value = state.theme || 'modern';
  paintScript();
  if (state.state === 'scanning') status.textContent = state.log || 'Scanning the joined video…';
  else if (state.state === 'preparing') status.textContent = state.log || 'Cutting the reviewed script…';
  else if (state.state === 'failed') status.textContent = state.error || 'That step failed.';
  else if (state.state === 'storyboard') {
    status.textContent = 'The storyboard is ready. Approve it before the video is made.';
    location.href = `/pipeline/storyboard/?project=${encodeURIComponent(project)}`;
  } else if (state.state === 'script') status.textContent = 'Review the script, then continue.';
  else status.textContent = 'Set the order, the length and the style.';
  if (state.state === 'scanning' || state.state === 'preparing') setTimeout(load, 1500);
}

async function load() {
  state = await api(`/api/assemble/${project}`);
  paint();
}

document.getElementById('lengths').addEventListener('click', async event => {
  const button = event.target.closest('button[data-length]');
  if (!button) return;
  state = await api(`/api/assemble/${project}/choices`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({length: button.dataset.length, theme: document.getElementById('theme').value})});
  paint();
});
document.getElementById('theme').addEventListener('change', async event => {
  state = await api(`/api/assemble/${project}/choices`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({theme: event.target.value, length: state.length})});
});
document.getElementById('length-typed').addEventListener('change', async event => {
  const typed = event.target.value.trim();
  if (!typed) return;
  try {
    state = await api(`/api/assemble/${project}/choices`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({length: typed, theme: document.getElementById('theme').value})});
    paint();
  } catch (error) { status.textContent = error.message; }
});
document.getElementById('scan').addEventListener('click', async () => {
  status.textContent = 'Joining the clips and writing the script…';
  const typed = document.getElementById('length-typed').value.trim();
  state = await api(`/api/assemble/${project}/scan`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({length: typed || state.length, theme: document.getElementById('theme').value})});
  paint();
});
document.getElementById('prepare').addEventListener('click', async () => {
  status.textContent = 'Cutting the reviewed script…';
  state = await api(`/api/assemble/${project}/prepare`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({theme: document.getElementById('theme').value})});
  paint();
});

const themes = await (await fetch('/library/themes/index.json')).json();
document.getElementById('theme').replaceChildren(...themes.map(name => {
  const option = document.createElement('option');
  option.value = name;
  option.textContent = name;
  return option;
}));

if (!project) status.textContent = 'Open a clip project from the library.';
else load().catch(error => { status.textContent = error.message; });
