// Guided tour of the ARVE screens. Highlights the real controls and explains
// the next click. The coding-tool setup wizard stays separate.

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'disabled') el.disabled = Boolean(value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
};

const TOURS = {
  home: {
    doneKey: 'tourHomeDone',
    steps: [
      {
        title: 'Welcome to ARVE',
        body: 'This is your video library. The tour points at each control and says what it is for. You can skip it and start it again from Tour in the footer.',
      },
      {
        title: 'Import a video',
        body: 'Press Import video and choose a clip from this computer. ARVE copies it into your library. You do not type a folder path.',
        target: '#import-video',
      },
      {
        title: 'Your videos',
        body: 'Each card is one video. Open a ready card to reach its timeline, where you watch the edit and mark what should change.',
        target: '#library .vid-card, #library',
        wait: '#library .vid-card, #library .empty',
      },
      {
        title: 'Edit styles',
        body: 'Open Edit styles to browse themes, captions, and effects. Tell Alo the look you want, or ask it to learn a style from a reel.',
        target: '.home-nav a[href="/dashboard/styles.html"]',
      },
      {
        title: 'Ask Alo',
        body: 'Ask Alo how to import a video, open the timeline, or change a scene. Alo can also start an edit when your coding tool is connected.',
        target: '.arve-ask',
      },
      {
        title: 'Open a timeline next',
        body: 'Open a video from the library. The next tour shows Play, the scenes, notes, Fix Now, and Finish video.',
        target: '#library a.vid[href*="review"], #library',
        lastLabel: 'Got it',
      },
    ],
  },
  review: {
    doneKey: 'tourReviewDone',
    wait: '#app:not([hidden]), #learn:not([hidden])',
    steps: () => {
      const stylePhase = document.body.dataset.phase === 'style';
      return [
        {
          title: 'Watch the video',
          body: 'Press Play, or tap Space. The arrows step one frame. Pause on the moment you want to talk about.',
          target: '#transport, #play',
          wait: '#play',
        },
        {
          title: 'Pick a scene',
          body: 'Each block on the timeline is a scene. Click one to jump there. Cut, Trim, and Divide change the length.',
          target: 'button.sec, #timeline',
          wait: 'button.sec, #timeline',
        },
        {
          title: stylePhase ? 'Pick a style' : 'Styles and effects',
          body: stylePhase
            ? 'Choose a look on the right. That style goes on the whole video. You can drag a style onto one scene too.'
            : 'The panel on the right holds styles and effects. Pick one for the whole video, or drag it onto a scene.',
          target: '#editor-panel',
          wait: '#editor-panel',
        },
        {
          title: stylePhase ? 'Then render' : 'Render when it looks right',
          body: stylePhase
            ? 'After you pick a style, Render appears. Press it to make the video. Then you can finish or keep changing the look.'
            : 'Press Render to make the video with the current style and effects. Finish video saves the final file when you are happy.',
          target: stylePhase ? '#editor-panel' : '#render-video, #finish, #bar',
          wait: '#bar',
        },
        {
          title: 'Finish or ask Alo',
          body: 'Finish video saves this version and downloads it. If you get stuck, press Ask Alo. Tour in the footer starts this walkthrough again.',
          target: '#finish, .arve-ask',
          lastLabel: 'Start editing',
        },
      ];
    },
  },
  storyboard: {
    doneKey: 'tourStoryboardDone',
    wait: '#board:not([hidden]), #approve',
    steps: [
      {
        title: 'Approve the plan',
        body: 'This storyboard is the plan for the video. Watch the preview, then click a scene to jump to it.',
        target: '#screen, .stage',
        wait: '#play, #screen',
      },
        {
          title: 'Change a scene first',
          body: 'If a scene is wrong, type what to change. When the plan looks right, press Make my video or Make it again.',
          target: '#approve, #actions .primary, #actions',
          wait: '#approve, #actions',
        },
      {
        title: 'Then open the timeline',
        body: 'After the video is made, Timeline opens the review page. That is where you watch the cut and mark fixes.',
        target: '#review-link, #links',
        lastLabel: 'Got it',
      },
    ],
  },
};

let active = null;

export function pageKind(pathname = location.pathname, search = location.search) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const project = new URLSearchParams(search).get('project');
  if (path === '/dashboard' || path === '/dashboard/index.html') return 'home';
  if (path.startsWith('/pipeline/review') && project) return 'review';
  if (path.startsWith('/pipeline/storyboard') && project) return 'storyboard';
  return '';
}

function visible(el) {
  if (!el || el.hidden) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function findTarget(selector) {
  if (!selector) return null;
  for (const part of selector.split(',').map(item => item.trim()).filter(Boolean)) {
    const el = document.querySelector(part);
    if (visible(el)) return el;
  }
  return document.querySelector(selector.split(',')[0].trim());
}

async function waitFor(selector, timeout = 8000) {
  if (!selector) return null;
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const el = findTarget(selector);
    if (visible(el)) return el;
    await sleep(120);
  }
  return findTarget(selector);
}

async function saveFlags(patch) {
  const response = await fetch('/api/arve/settings', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(patch),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not save the tour.');
  return body.settings;
}

function overlaps(a, b) {
  return !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right);
}

function placeCard(card, rect) {
  const gap = 14;
  const width = card.offsetWidth;
  const height = card.offsetHeight;
  const footer = 72;
  const topBar = 72;
  let top;
  let left;
  if (!rect) {
    top = Math.max(topBar, (innerHeight - height) / 2);
    left = (innerWidth - width) / 2;
  } else if (innerWidth < 800 || rect.height > innerHeight * 0.42) {
    top = innerHeight - height - footer;
    left = 16;
  } else {
    const below = rect.bottom + gap;
    const above = rect.top - gap - height;
    if (below + height <= innerHeight - footer) top = below;
    else if (above >= topBar) top = above;
    else top = innerHeight - height - footer;
    left = rect.left;
  }
  left = Math.min(Math.max(16, left), innerWidth - width - 16);
  top = Math.min(Math.max(topBar, top), innerHeight - height - footer);
  card.style.top = `${Math.round(top)}px`;
  card.style.left = `${Math.round(left)}px`;
}

function fitHole(hole, rect) {
  const pad = 8;
  hole.hidden = false;
  hole.style.top = `${Math.round(rect.top - pad)}px`;
  hole.style.left = `${Math.round(rect.left - pad)}px`;
  hole.style.width = `${Math.round(rect.width + pad * 2)}px`;
  hole.style.height = `${Math.round(rect.height + pad * 2)}px`;
}

function scrollerFor(target) {
  let node = target?.parentElement;
  while (node && node !== document.body) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 4) return node;
    node = node.parentElement;
  }
  return document.scrollingElement || document.documentElement;
}

function revealTarget(target, card) {
  if (!target) return;
  const scroller = scrollerFor(target);
  const roomTop = 80;
  const roomBottom = (card?.getBoundingClientRect().top ?? innerHeight - 72) - 12;
  let rect = target.getBoundingClientRect();
  if (rect.bottom > roomBottom) scroller.scrollTop += rect.bottom - roomBottom;
  rect = target.getBoundingClientRect();
  if (rect.top < roomTop) scroller.scrollTop -= roomTop - rect.top;
}

let painting = false;

function paint() {
  if (!active || painting) return;
  painting = true;
  try {
    paintNow();
  } finally {
    painting = false;
  }
}

function paintNow() {
  if (!active) return;
  const step = active.steps[active.index];
  const target = findTarget(step.target);
  const rect = visible(target) ? target.getBoundingClientRect() : null;
  const hole = active.root.querySelector('.arve-tour-hole');
  const scrim = active.root.querySelector('.arve-tour-scrim');
  if (rect) {
    scrim.hidden = true;
    fitHole(hole, rect);
  } else {
    hole.hidden = true;
    scrim.hidden = false;
  }
  active.root.querySelector('.arve-tour-kicker').textContent = `Step ${active.index + 1} of ${active.steps.length}`;
  active.root.querySelector('.arve-tour-title').textContent = step.title;
  active.root.querySelector('.arve-tour-body').textContent = step.body;
  active.root.querySelector('.arve-tour-back').hidden = active.index === 0;
  const next = active.root.querySelector('.arve-tour-next');
  next.textContent = active.index === active.steps.length - 1 ? (step.lastLabel || 'Done') : 'Next';
  const card = active.root.querySelector('.arve-tour-card');
  placeCard(card, rect);
  if (rect && target && overlaps(target.getBoundingClientRect(), card.getBoundingClientRect())) {
    revealTarget(target, card);
    const nextRect = target.getBoundingClientRect();
    fitHole(hole, nextRect);
    placeCard(card, nextRect);
  }
}

async function showStep() {
  if (!active) return;
  active.busy = true;
  const next = active.root.querySelector('.arve-tour-next');
  const back = active.root.querySelector('.arve-tour-back');
  if (next) next.disabled = true;
  if (back) back.disabled = true;
  const step = active.steps[active.index];
  if (step.wait || step.target) await waitFor(step.wait || step.target);
  if (!active) return;
  if (step.prepare) await step.prepare();
  if (!active) return;
  paint();
  const target = findTarget(step.target);
  if (target) revealTarget(target, active.root.querySelector('.arve-tour-card'));
  paint();
  active.busy = false;
  if (next) next.disabled = false;
  if (back) back.disabled = false;
  next?.focus({preventScroll: true});
}

async function finish(markDone) {
  if (!active) return;
  const {doneKey, onSaved} = active;
  stopTour();
  if (!markDone) return;
  try {
    const settings = await saveFlags({[doneKey]: true});
    onSaved?.(settings);
  } catch { /* the tour can run again next time */ }
}

function onKey(event) {
  if (!active) return;
  if (event.key === 'Escape') { event.preventDefault(); finish(true); }
  if (event.key === 'Enter' && event.target.closest('button')) return;
  if (event.key === 'ArrowRight' || event.key === 'Enter') { event.preventDefault(); nextStep(); }
  if (event.key === 'ArrowLeft') { event.preventDefault(); prevStep(); }
}

function nextStep() {
  if (!active || active.busy) return;
  if (active.index >= active.steps.length - 1) { finish(true); return; }
  active.index += 1;
  showStep();
}

function prevStep() {
  if (!active || active.busy || active.index === 0) return;
  active.index -= 1;
  showStep();
}

export function stopTour() {
  if (!active) return;
  window.removeEventListener('resize', paint);
  window.removeEventListener('scroll', paint, true);
  window.removeEventListener('keydown', onKey);
  active.root.remove();
  document.body.classList.remove('arve-tour-open');
  active = null;
}

export async function startTour(kind, {settings, onSaved, force = false} = {}) {
  const tour = TOURS[kind];
  if (!tour) return;
  if (!force && settings?.[tour.doneKey]) return;
  stopTour();
  document.getElementById('arve-layer')?.remove();
  if (tour.wait) await waitFor(tour.wait, 12000);
  const steps = typeof tour.steps === 'function' ? tour.steps() : tour.steps;
  const root = h('div', {id: 'arve-tour', class: 'arve-tour', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'arve-tour-title'},
    h('div', {class: 'arve-tour-scrim'}),
    h('div', {class: 'arve-tour-hole', hidden: true}),
    h('div', {class: 'arve-tour-card'},
      h('p', {class: 'arve-tour-kicker'}, 'Tour'),
      h('h2', {id: 'arve-tour-title', class: 'arve-tour-title'}, ''),
      h('p', {class: 'arve-tour-body'}, ''),
      h('div', {class: 'arve-tour-row'},
        h('button', {type: 'button', class: 'arve-btn ghost', onclick: () => finish(true)}, 'Skip tour'),
        h('span', {class: 'arve-grow'}),
        h('button', {type: 'button', class: 'arve-btn ghost arve-tour-back', onclick: prevStep}, 'Back'),
        h('button', {type: 'button', class: 'arve-btn arve-tour-next', onclick: nextStep}, 'Next'),
      ),
    ),
  );
  document.body.append(root);
  document.body.classList.add('arve-tour-open');
  active = {kind, steps, index: 0, doneKey: tour.doneKey, root, onSaved};
  window.addEventListener('resize', paint);
  window.addEventListener('scroll', paint, true);
  window.addEventListener('keydown', onKey);
  await showStep();
}

export async function replayTour({onSaved} = {}) {
  const settings = await saveFlags({tourHomeDone: false, tourReviewDone: false, tourStoryboardDone: false});
  onSaved?.(settings);
  const kind = pageKind();
  if (!kind) { location.href = '/dashboard/'; return; }
  await startTour(kind, {settings, onSaved, force: true});
}

export function maybeStartTour(settings, {onSaved} = {}) {
  if (!settings?.onboarded) return;
  if (document.getElementById('arve-onboarding') || document.getElementById('arve-tour')) return;
  const kind = pageKind();
  if (!kind) return;
  document.getElementById('arve-layer')?.remove();
  startTour(kind, {settings, onSaved}).catch(() => {});
}
