import {mountEditPanel} from './edit-panel.js';
import {mountPlayer} from './player.js';

const params = new URLSearchParams(location.search);
const project = params.get('project');
const sceneId = params.get('scene');
const status = document.getElementById('status');
document.getElementById('back').href = `/dashboard/video.html?project=${encodeURIComponent(project)}`;
document.getElementById('timeline').href = `/pipeline/review/?project=${encodeURIComponent(project)}`;

const story = await (await fetch(`/projects/${project}/storyboard.json`, {cache: 'no-store'})).json();
const {sectionsOf} = await import('/pipeline/sections.js');
const wordsFile = await fetch(`/projects/${project}/words.json`, {cache: 'no-store'}).then(r => r.ok ? r.json() : []).catch(() => []);
const words = Array.isArray(wordsFile) ? wordsFile : wordsFile.words ?? [];
const scene = sectionsOf(story, {words}).find(item => item.id === sceneId);
document.getElementById('title').textContent = scene ? (scene.title || scene.id) : 'Scene';
const player = document.getElementById('player');
mountPlayer(player);
const cut = await fetch(`/projects/${project}/out/cut.mp4`, {method: 'HEAD', cache: 'no-store'});
player.src = cut.ok ? `/projects/${project}/out/cut.mp4` : `/projects/${project}/footage.mp4`;
if (scene) {
  const closed = [0.8, 3.0, 5.0, 5.4];
  const at = closed.find(time => time >= scene.start && time < scene.end) ?? scene.start;
  player.addEventListener('loadedmetadata', () => { player.currentTime = at; });
}

function friendlyName(item) {
  if (item.name) return item.name;
  const id = String(item.piece || '').split('/').pop().replace(/-/g, ' ');
  return id ? id.charAt(0).toUpperCase() + id.slice(1) : 'Item';
}

let selected = -1;

function sceneItems() {
  return (story.overlays || []).map((item, index) => ({item, index})).filter(({item}) => scene && item.start < scene.end && item.end > scene.start);
}

function itemDetail(item) {
  const props = item.props || {};
  const words = ['text', 'label', 'value', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight']
    .map(key => props[key])
    .filter(Boolean)
    .map(value => String(value).replace(/\s+/g, ' ').trim());
  const piece = item.piece || 'Item';
  return words.length ? `${piece} · ${words.join(' · ')}` : piece;
}

function showEditor() {
  const form = document.getElementById('item-edit');
  const entry = sceneItems().find(({index}) => index === selected);
  form.hidden = !entry;
  if (!entry) return;
  document.getElementById('item-edit-name').textContent = friendlyName(entry.item);
  document.getElementById('item-edit-detail').textContent = itemDetail(entry.item);
  document.getElementById('item-start').value = String(entry.item.start);
  document.getElementById('item-end').value = String(entry.item.end);
}

function showApplied() {
  document.getElementById('applied').replaceChildren(...sceneItems().map(({item, index}) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = index === selected ? 'on' : '';
    button.textContent = `${friendlyName(item)} · ${item.start.toFixed(1)}–${item.end.toFixed(1)} s`;
    button.addEventListener('click', () => { selected = index; showApplied(); showEditor(); });
    li.append(button);
    return li;
  }));
  showEditor();
}
selected = sceneItems()[0]?.index ?? -1;
showApplied();

async function saveItem(remove = false) {
  if (selected < 0) return;
  const response = await fetch(`/api/projects/${project}/overlay-edit`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({
    index: selected,
    start: Number(document.getElementById('item-start').value),
    end: Number(document.getElementById('item-end').value),
    remove,
  })});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { status.textContent = body.error || 'Could not update that item.'; return; }
  story.overlays = body.overlays;
  if (remove) selected = -1;
  status.textContent = remove ? 'Removed from this scene. Making the video again…' : 'Timing saved. Making the video again…';
  showApplied();
  await fetch(`/api/projects/${project}/render`, {method: 'POST'});
}

document.getElementById('item-edit').addEventListener('submit', event => { event.preventDefault(); saveItem(false); });
document.getElementById('item-remove').addEventListener('click', () => saveItem(true));

const drop = document.getElementById('drop');
drop.addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', async event => {
  event.preventDefault();
  drop.classList.remove('over');
  const item = JSON.parse(event.dataTransfer.getData('application/json') || '{}');
  if (!item.piece || !scene) return;
  const response = await fetch(`/api/projects/${project}/overlay`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({...item, scene: scene.id, start: scene.start, end: scene.end})});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { status.textContent = body.error || 'Could not apply that.'; return; }
  story.overlays = body.overlays;
  status.textContent = `${item.name || item.piece} is on this scene.`;
  showApplied();
});

await mountEditPanel(document.getElementById('panel'), {theme: story.theme});
