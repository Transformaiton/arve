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

function showApplied() {
  const applied = (story.overlays || []).filter(item => scene && item.start < scene.end && item.end > scene.start);
  document.getElementById('applied').replaceChildren(...applied.map(item => {
    const li = document.createElement('li');
    li.textContent = `${friendlyName(item)} · ${item.start.toFixed(1)}–${item.end.toFixed(1)} s`;
    return li;
  }));
}
showApplied();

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
