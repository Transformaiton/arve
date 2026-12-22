import {mountEditPanel} from './edit-panel.js';

const project = new URLSearchParams(location.search).get('project');
const status = document.getElementById('status');
const scenesEl = document.getElementById('scenes');
const player = document.getElementById('player');
document.getElementById('timeline').href = `/pipeline/review/?project=${encodeURIComponent(project)}`;

async function loadBoard() {
  const story = await (await fetch(`/projects/${project}/storyboard.json`, {cache: 'no-store'})).json();
  document.getElementById('title').textContent = story.title || project;
  const cut = await fetch(`/projects/${project}/out/cut.mp4`, {method: 'HEAD', cache: 'no-store'});
  player.src = cut.ok ? `/projects/${project}/out/cut.mp4` : `/projects/${project}/footage.mp4`;
  const {sectionsOf} = await import('/pipeline/sections.js');
  const wordsFile = await fetch(`/projects/${project}/words.json`, {cache: 'no-store'}).then(r => r.ok ? r.json() : []).catch(() => []);
  const words = Array.isArray(wordsFile) ? wordsFile : wordsFile.words ?? [];
  const scenes = sectionsOf(story, {words});
  scenesEl.replaceChildren(...scenes.map((scene, index) => {
    const li = document.createElement('li');
    li.className = 'scene-drop';
    li.dataset.scene = scene.id;
    const img = document.createElement('img');
    img.alt = '';
    img.src = `/api/library-thumb?project=${encodeURIComponent(project)}&at=${encodeURIComponent(String(scene.start + 0.2))}`;
    const link = document.createElement('a');
    link.href = `/dashboard/scene.html?project=${encodeURIComponent(project)}&scene=${encodeURIComponent(scene.id)}`;
    link.textContent = `${index + 1}. ${scene.title || scene.id}`;
    li.append(img, link);
    li.addEventListener('dragover', event => { event.preventDefault(); li.classList.add('over'); });
    li.addEventListener('dragleave', () => li.classList.remove('over'));
    li.addEventListener('drop', async event => {
      event.preventDefault();
      li.classList.remove('over');
      const item = JSON.parse(event.dataTransfer.getData('application/json') || '{}');
      if (!item.piece) return;
      const response = await fetch(`/api/projects/${project}/overlay`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({...item, scene: scene.id, start: scene.start, end: scene.end})});
      const body = await response.json().catch(() => ({}));
      status.textContent = response.ok ? `${item.name || item.piece} is on ${scene.title || scene.id}.` : (body.error || 'Could not apply that.');
    });
    return li;
  }));
  return story;
}

async function chooseStyle(theme) {
  status.textContent = `Making the video in ${theme}…`;
  await fetch(`/api/projects/${project}/theme`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({theme})});
  const response = await fetch(`/api/projects/${project}/render`, {method: 'POST'});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { status.textContent = body.error || 'Could not start.'; return; }
  const wait = async () => {
    const board = await (await fetch(`/api/projects/${project}/storyboard`, {cache: 'no-store'})).json();
    if (board.make?.running) { setTimeout(wait, 2000); return; }
    if (board.make?.qa === 'FAIL') {
      const qa = await fetch(`/projects/${project}/out/qa.json`, {cache: 'no-store'}).then(r => r.ok ? r.json() : null).catch(() => null);
      const lines = (qa?.issues || []).map(issue => `${issue.level || 'FAIL'}: ${issue.msg}`).join('\n');
      window.arveTellAlo?.(`The video is made, but the quality check found problems. I can help fix them.${lines ? '\n' + lines : ''}`);
      status.textContent = 'The video is made. Alo has the quality-check notes.';
    } else status.textContent = 'The video is ready, divided into scenes.';
    player.src = `/projects/${project}/out/cut.mp4?v=${Date.now()}`;
    loadBoard().catch(() => {});
  };
  wait();
}

const story = await loadBoard();
await mountEditPanel(document.getElementById('panel'), {theme: story.theme, onTheme: chooseStyle});
