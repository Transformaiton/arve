import {mountEditPanel} from './edit-panel.js';
import {mountPlayer} from './player.js';

const project = new URLSearchParams(location.search).get('project');
const status = document.getElementById('status');
const scenesEl = document.getElementById('scenes');
const player = document.getElementById('player');
mountPlayer(player);
document.getElementById('timeline').href = `/pipeline/review/?project=${encodeURIComponent(project)}`;

function plainIssues(issues) {
  return (issues || []).map(issue => {
    if (issue.check === 'captions-heard') return 'Some captions do not match the words that are spoken.';
    if (issue.check === 'text-safe-zone') return 'Some words sit under the app buttons or the top bar.';
    if (issue.check === 'text-size') return 'Some words are too small to read on a phone.';
    return issue.msg;
  }).filter((line, index, all) => all.indexOf(line) === index);
}

async function applyItem(scene, item) {
  const response = await fetch(`/api/projects/${project}/overlay`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({...item, scene: scene.id, start: scene.start, end: scene.end})});
  const body = await response.json().catch(() => ({}));
  status.textContent = response.ok ? `${item.name || item.piece} is on ${scene.title || scene.id}.` : (body.error || 'Could not add that.');
}

async function loadBoard() {
  const story = await (await fetch(`/projects/${project}/storyboard.json`, {cache: 'no-store'})).json();
  document.getElementById('title').textContent = story.title || project;
  const cut = await fetch(`/projects/${project}/out/cut.mp4`, {method: 'HEAD', cache: 'no-store'});
  player.src = cut.ok ? `/projects/${project}/out/cut.mp4` : `/projects/${project}/footage.mp4`;
  player.addEventListener('loadedmetadata', () => { if (player.currentTime < 0.05) player.currentTime = 3; }, {once: true});
  const {sectionsOf} = await import('/pipeline/sections.js');
  const wordsFile = await fetch(`/projects/${project}/words.json`, {cache: 'no-store'}).then(r => r.ok ? r.json() : []).catch(() => []);
  const words = Array.isArray(wordsFile) ? wordsFile : wordsFile.words ?? [];
  const scenes = sectionsOf(story, {words});
  scenesEl.replaceChildren(...scenes.map((scene, index) => {
    const li = document.createElement('li');
    li.className = 'scene-drop';
    li.dataset.scene = scene.id;
    const link = document.createElement('a');
    link.href = `/dashboard/scene.html?project=${encodeURIComponent(project)}&scene=${encodeURIComponent(scene.id)}`;
    const img = document.createElement('img');
    img.alt = '';
    const closed = [0.8, 3.0, 5.0, 5.4];
    const at = closed.find(time => time >= scene.start && time < scene.end) ?? Math.min(scene.end - 0.05, scene.start + 0.4);
    img.src = `/api/library-thumb?project=${encodeURIComponent(project)}&from=cut&at=${encodeURIComponent(String(at))}`;
    const label = document.createElement('span');
    label.textContent = `${index + 1}. ${scene.title || scene.id}`;
    link.append(img, label);
    li.append(link);
    li.addEventListener('dragover', event => { event.preventDefault(); li.classList.add('over'); });
    li.addEventListener('dragleave', () => li.classList.remove('over'));
    li.addEventListener('drop', event => {
      event.preventDefault();
      li.classList.remove('over');
      const item = JSON.parse(event.dataTransfer.getData('application/json') || '{}');
      if (item.piece) applyItem(scene, item);
    });
    return li;
  }));
  return story;
}

async function chooseStyle(theme) {
  status.textContent = `Making the video in the ${theme} style…`;
  await fetch(`/api/projects/${project}/theme`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({theme})});
  const assembled = await fetch(`/api/assemble/${project}`, {cache: 'no-store'}).then(r => r.ok).catch(() => false);
  const cut = await fetch(`/projects/${project}/out/cut.mp4`, {method: 'HEAD', cache: 'no-store'});
  if (assembled && !cut.ok) {
    status.textContent = 'Approve the storyboard before the first full make.';
    location.href = `/pipeline/storyboard/?project=${encodeURIComponent(project)}`;
    return;
  }
  const response = await fetch(`/api/projects/${project}/render`, {method: 'POST'});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) { status.textContent = body.error || 'Could not start.'; return; }
  const wait = async () => {
    const board = await (await fetch(`/api/projects/${project}/storyboard`, {cache: 'no-store'})).json();
    if (board.make?.running) { setTimeout(wait, 2000); return; }
    if (board.make?.qa === 'FAIL') {
      const qa = await fetch(`/projects/${project}/out/qa.json`, {cache: 'no-store'}).then(r => r.ok ? r.json() : null).catch(() => null);
      const lines = plainIssues(qa?.issues);
      window.arveTellAlo?.(`The video is made, but a few things need a fix.\n${lines.join('\n')}\nI can help fix them.`);
      status.textContent = 'The video is made. Alo has the notes.';
    } else status.textContent = 'The video is ready. Open a scene to edit it.';
    player.src = `/projects/${project}/out/cut.mp4?v=${Date.now()}`;
    loadBoard().catch(() => {});
  };
  wait();
}

const story = await loadBoard();
await mountEditPanel(document.getElementById('panel'), {theme: story.theme, onTheme: chooseStyle});
