import { courses, Game } from './game.js?v=3';
import { World } from './world.js?v=3';
import { LiteWorld } from './world-lite.js?v=3';

const $ = id => document.getElementById(id);
const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const pad = n => String(n).padStart(2, '0');
const asTime = seconds => {
  const ticks = Math.floor(seconds * 100);
  return pad(Math.floor(ticks / 6000)) + ':' + pad(Math.floor(ticks / 100) % 60) + ',' + pad(ticks % 100);
};
function readSetting(key) {
  try { return localStorage.getItem('taksprang.v1.' + key); } catch { return null; }
}
function writeSetting(key, value) {
  try { localStorage.setItem('taksprang.v1.' + key, value); } catch { /* In-memory state remains available. */ }
}

const courseInfo = ['Lett', 'Krevende'];
// Obstacle layouts have separate times so a record always represents this course.
const recordKey = level => 'record.parkour2.' + level.id;
const records = courses.map(level => {
  const value = Number(readSetting(recordKey(level)));
  return Number.isFinite(value) && value > 0 ? value : Infinity;
});
const grid = $('course-grid');
courses.forEach((level, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'course-card';
  button.setAttribute('aria-pressed', String(index === 0));
  button.innerHTML = '<img width="240" height="120" alt="" src="./assets/course-' + level.id + '.webp">' +
    '<span class="card-index">' + pad(level.id) + '</span><span class="card-name">' + level.name + '</span>' +
    '<span class="card-state">' + icon('check') + '</span>';
  button.addEventListener('click', () => { if (game.level !== level) selectCourse(level); });
  grid.append(button);
});

let canvas = $('world');
let world;
// Build only the selected scene. Setup can run before the timed part of a race.
function loadWorld() {
  if (world?.level === game.level) return;
  try {
    if (!world) {
      const context = canvas.getContext('webgl2', {antialias:true, powerPreference:'high-performance'});
      world = context ? new World(canvas, context) : new LiteWorld(canvas);
    }
    world.setLevel(game.level);
  } catch (error) {
    console.info('Viser 3D med Canvas-rendering.', error.message);
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
    installCameraDrag();
    world = new LiteWorld(canvas);
    world.setLevel(game.level);
  }
}
const game = new Game(courses[0], onGameEvent);
const viewport = $('viewport');
const held = new Set();
const controls = { forward: 0, strafe: 0, jump: false, roll: false, lookX: 0, lookY: 0 };
let movePointer = null;
let viewPointer = null;
let jumpPointer = null;
let pointerPosition;
let stickOrigin;
let recentRoof = 0;
let messageUntil = 0;
let lastTimer = '';
let lastBuffs = '';
let lastHint;
let bestRun = false;
let sound = readSetting('sound') === 'on';
let audioContext;
let expanded = false;
let previousFrame = 0;
let lastRender = -Infinity;
let tourIndex = -1;
let waitingForMove = true;
let previousBest = Infinity;
let splits = [];
let bestSplits = [];
let splitUntil = 0;
let lastSpeed = -1;
let lastDistance = -1;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function resetInputs() {
  held.clear();
  Object.assign(controls, { forward: 0, strafe: 0, jump: false, roll: false, lookX: 0, lookY: 0 });
  movePointer = viewPointer = jumpPointer = null;
  $('stick').firstElementChild.style.transform = '';
}
function updateSoundButton() {
  $('audio').innerHTML = icon(sound ? 'volume' : 'muted');
  $('audio').title = sound ? 'Slå av lyd' : 'Slå på lyd';
  $('audio').setAttribute('aria-label', sound ? 'Slå av lyd' : 'Slå på lyd');
  $('audio').setAttribute('aria-pressed', String(sound));
}
function initAudio() {
  if (!sound || !(window.AudioContext || window.webkitAudioContext)) return;
  try {
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    audioContext.resume().catch(() => {});
  } catch { /* Play continues when audio is unavailable. */ }
}
function chime(from, to, duration, volume = .06, delay = 0) {
  if (!sound || !audioContext || audioContext.state !== 'running') return;
  const t = audioContext.currentTime + delay;
  const tone = audioContext.createOscillator();
  const gain = audioContext.createGain();
  tone.type = 'sine';
  tone.frequency.setValueAtTime(from, t);
  tone.frequency.exponentialRampToValueAtTime(to, t + duration);
  gain.gain.setValueAtTime(.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + .012);
  gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
  tone.connect(gain).connect(audioContext.destination);
  tone.start(t);
  tone.stop(t + duration + .02);
}
$('audio').addEventListener('click', () => {
  sound = !sound;
  writeSetting('sound', sound ? 'on' : 'off');
  initAudio(); updateSoundButton(); chime(410, 620, .13);
});
function notify(message) {
  $('event-message').textContent = message;
  $('event-message').classList.add('shown');
  messageUntil = performance.now() + 1550;
}
function onGameEvent(name, info) {
  switch (name) {
    case 'fall':
      recentRoof = game.checkpointIndex;
      if (info.reason === 'impact') {
        const action = document.documentElement.classList.contains('touch') ? 'Rull' : 'E';
        notify('Hard landing! Trykk ' + action + ' like før du treffer bakken.');
        messageUntil = performance.now() + 2800;
      } else {
        notify(game.checkpointIndex ? 'Tilbake til sjekkpunktet' : 'Tilbake på starttaket');
      }
      chime(160, 72, .22);
      break;
    case 'vault':
      notify('Rent sprang · ekstra fart');
      messageUntil = performance.now() + 840;
      break;
    case 'mantle':
      notify('Kantgrep!');
      break;
    case 'land':
      if (info.index > 0 && splits[info.index] === undefined) {
        splits[info.index] = game.elapsed;
        const target = bestSplits[info.index];
        if (Number.isFinite(target)) {
          const difference = game.elapsed - target;
          $('split').textContent = formatDelta(difference);
          $('split').classList.toggle('behind', difference > 0);
          $('split').hidden = false;
          splitUntil = game.elapsed + 2.5;
        }
      }
      recentRoof = info.index;
      chime(92, 50, .075, .027);
      break;
    case 'jump': chime(126, 215, .12, .036); break;
    case 'climb': chime(135, 250, .19, .035); break;
    case 'rollEarly':
      notify('For tidlig. Trykk igjen rett før landing.');
      break;
    case 'roll':
      if (info.landing) {
        notify('Myk landing!');
        chime(250, 440, .16, .05);
      } else {
        chime(145, 72, .16, .04);
      }
      break;
    case 'pickup':
      notify(info.type === 'speed' ? 'Fartsboost!' : 'Superhopp!');
      chime(420, 840, .16); chime(630, 1000, .17, .045, .09);
      break;
    case 'checkpoint': notify('Sjekkpunkt nådd'); chime(440, 660, .2); break;
    case 'finish': {
      const i = courses.indexOf(game.level);
      previousBest = records[i];
      bestRun = info.time < previousBest;
      if (bestRun) {
        records[i] = info.time;
        writeSetting(recordKey(game.level), String(info.time));
        writeSetting(recordKey(game.level) + '.splits', JSON.stringify({time:info.time, splits}));
      }
      chime(440, 550, .17); chime(550, 660, .2, .055, .13); chime(660, 880, .4, .06, .27);
      resetInputs();
      releaseMouse();
      updateCourse();
      renderState();
      break;
    }
    case 'start': case 'resume': case 'pause': renderState(); break;
  }
}
function formatDelta(seconds) {
  if (Math.abs(seconds) < .005) return '0,00 s';
  return (seconds > 0 ? '+' : '−') + Math.abs(seconds).toFixed(2).replace('.', ',') + ' s';
}
function updateCourse() {
  const index = courses.indexOf(game.level);
  const record = records[index];
  $('console').dataset.level = game.level.id;
  const distance = game.startZ - game.level.finishZ;
  $('length').textContent = Math.round(distance) + ' m';
  $('difficulty').textContent = courseInfo[index];
  $('hud-record').textContent = Number.isFinite(record) ? asTime(record) : '––:––,––';
  $('gates').replaceChildren();
  for (const roof of game.level.platforms.slice(1)) {
    const point = document.createElement('i');
    point.style.left = (game.startZ - roof.z) / distance * 100 + '%';
    point.classList.toggle('checkpoint', Boolean(roof.checkpoint));
    $('gates').append(point);
  }
  $('course-number').textContent = 'BANE ' + pad(game.level.id);
  $('course-title').textContent = game.level.name;
  $('course-title').classList.toggle('long', game.level.name.length > 10);
  $('record-time').textContent = Number.isFinite(record) ? asTime(record) : 'Ingen rekord';
  $('record-time').setAttribute('aria-label', Number.isFinite(record) ? 'Personlig rekord ' + asTime(record) : 'Ingen rekord ennå');
  Array.from(grid.children).forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
}
function releaseMouse() {
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}
function acquireMouse() {
  canvas.focus({ preventScroll: true });
  if (document.documentElement.classList.contains('touch') || document.pointerLockElement === canvas) return;
  try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* Drag and arrow keys also control the view. */ }
}
function begin() {
  if (game.state !== 'ready' && game.state !== 'paused') return;
  tourIndex = -1;
  initAudio(); resetInputs();
  loadWorld();
  if (game.state === 'ready') {
    try {
      const saved = JSON.parse(readSetting(recordKey(game.level) + '.splits'));
      bestSplits = saved?.time === records[courses.indexOf(game.level)] && Array.isArray(saved.splits) ? saved.splits : [];
    } catch { bestSplits = []; }
  }
  if (game.state === 'paused') game.resume(); else { game.start(); chime(480, 710, .16); }
  previousFrame = performance.now();
  acquireMouse();
  lastRender = -Infinity;
}
function pause() {
  if (game.state !== 'playing') return;
  resetInputs();
  game.pause();
  releaseMouse();
  if (!$('guide').open) $('overlay-primary').focus({ preventScroll: true });
}
function replay() {
  resetRun();
  begin();
}
function resetRun() {
  resetInputs();
  recentRoof = 0; bestRun = false;
  waitingForMove = true;
  splits = [];
  $('split').hidden = true;
  splitUntil = 0;
  tourIndex = -1;
  game.reset(game.level);
  $('event-message').classList.remove('shown');
  renderState();
}
function selectCourse(level) {
  game.reset(level);
  updateCourse();
  lastRender = -Infinity;
}
function renderState() {
  const mode = tourIndex >= 0 ? 'tour' : game.state;
  $('console').dataset.state = viewport.dataset.state = mode;
  $('tour').hidden = mode !== 'tour';
  $('move-label').textContent = document.documentElement.classList.contains('touch') ?
    'Beveg styrespaken for å starte klokka' : 'Beveg deg for å starte klokka';
  $('move-tip').hidden = !waitingForMove;
  $('pause').hidden = game.state !== 'playing';
  const paused = game.state === 'paused', finished = game.state === 'finished';
  $('overlay').hidden = !(paused || finished);
  if (paused || finished) {
    $('event-message').classList.remove('shown');
    $('overlay').querySelector('.overlay-kicker').textContent = 'BANE ' + pad(game.level.id) + ' / ' + game.level.name.toUpperCase();
    $('overlay-title').textContent = paused ? 'Løpet er pauset' : bestRun ? 'Ny rekord!' : 'I mål!';
    $('result-text').textContent = asTime(game.elapsed) + '  ·  ' + game.falls + ' fall';
    $('comparison').hidden = !finished || !Number.isFinite(previousBest);
    if (!$('comparison').hidden) $('comparison').textContent = formatDelta(game.elapsed - previousBest) + ' mot forrige rekord';
    $('overlay-primary').innerHTML = icon(paused ? 'play' : 'repeat') + (paused ? 'Fortsett løp' : 'Prøv igjen');
    if (finished) $('overlay-primary').focus({ preventScroll: true });
  }
  updateHud();
}
function updateHud() {
  const time = asTime(game.elapsed);
  if (time !== lastTimer) {
    const [whole, fraction] = time.split(',');
    $('timer').innerHTML = whole + '<span>,' + fraction + '</span>';
    lastTimer = time;
  }
  const status = game.state === 'ready' ? 'KLAR TIL START' : game.state === 'paused' ? 'PAUSE' : game.state === 'finished' ? 'I MÅL' :
    (game.level.id === 1 ? 'TAK ' : 'PLATTFORM ') + pad(recentRoof + 1) + ' / ' + pad(game.level.platforms.length);
  if ($('status').textContent !== status) $('status').textContent = status;
  const { speedTime, jumpTime } = game.player;
  const buffs = game.state === 'playing' ? [
    speedTime > 0 ? '<span class="buff">' + icon('bolt') + 'Fart · ' + Math.ceil(speedTime) + ' s</span>' : '',
    jumpTime > 0 ? '<span class="buff jump">' + icon('jump') + 'Hopp · ' + Math.ceil(jumpTime) + ' s</span>' : ''
  ].join('') : '';
  if (buffs !== lastBuffs) { $('effects').innerHTML = buffs; $('effects').hidden = !buffs; lastBuffs = buffs; }
  if (game.state === 'playing') {
    const speed = Math.round(Math.hypot(game.player.vx,game.player.vz) * 3.6);
    const left = Math.ceil((1 - game.progress) * (game.startZ - game.level.finishZ));
    if (lastSpeed !== speed) { $('speed').textContent = speed; lastSpeed = speed; }
    if (lastDistance !== left) { $('remaining').textContent = left + ' m igjen'; lastDistance = left; }
    $('progress').style.transform = 'scaleX(' + game.progress + ')';
    if (game.elapsed > splitUntil) $('split').hidden = true;
  }
  viewport.classList.toggle('boost', speedTime > 0 && game.state === 'playing');
  updateActionHint();
}

const actionHints = {
  climb: { key: 'Hold Space', touch: 'Hold Klatre', text: 'Løp mot veggen for å klatre' },
  hurdle: { key: 'Space', touch: 'Hopp', text: 'Hopp over hekken' },
  gate: { key: 'E', touch: 'Rull', text: 'Rull under porten' },
  drop: { text: 'Langt fall · gjør deg klar til å rulle' },
  roll: { key: 'E', touch: 'Rull', text: 'Rull nå for en myk landing' },
  armed: { text: 'Klar til å lande' }
};
function updateActionHint() {
  const hint = game.state === 'playing' ? (game.player.rollArmed ? 'armed' : game.hint) : '';
  const touch = document.documentElement.classList.contains('touch');
  const signature = (hint || '') + (touch ? '-touch' : '');
  if (lastHint === signature) return;
  lastHint = signature;
  const info = actionHints[hint];
  const prompt = $('action-hint');
  prompt.hidden = !info;
  prompt.dataset.action = hint || '';
  if (info) {
    $('action-key').hidden = !info.key;
    $('action-key').textContent = (touch ? info.touch : info.key) || '';
    $('action-text').textContent = info.text;
  }
  $('touch-jump').classList.toggle('suggested', hint === 'climb' || hint === 'hurdle');
  $('touch-jump').lastElementChild.textContent = hint === 'climb' ? 'Klatre' : 'Hopp';
  $('touch-roll').classList.toggle('suggested', hint === 'gate' || hint === 'roll');
}

const tourTips = {
  wall:'Hold hopp inne og løp mot klatreveggen.',
  hurdle:'Hopp rett før hekken for å få ekstra fart.',
  gate:'Rull under den lave porten.',
  block:'Følg pila rundt kassene.'
};
function showRoof(index) {
  const roofs = game.level.platforms;
  if (index < 0 || index >= roofs.length) return;
  tourIndex = index;
  const roof = roofs[index];
  const hurdle = game.level.obstacles.find(item => item.platformIndex === index);
  const pickup = game.level.pickups.find(item => Math.abs(item.z - roof.z) < roof.d / 2);
  let tip = 'Ta sats ved den gule kanten.';
  if (pickup) tip = pickup.type === 'speed' ? 'Plukk opp lynet for ekstra fart.' : 'Plukk opp pilen for superhopp.';
  if (hurdle) tip = tourTips[hurdle.type];
  if (roofs[index + 1]?.dropLanding) tip = 'Langt fall i vente. Rull rett før landing.';
  if (roof.dropLanding) tip = 'Sikt mot det grønne feltet og rull.';
  if (roof.finish) tip = hurdle ? 'Hopp over siste hekk og kryss målstreken.' : 'Spurt gjennom målporten.';
  $('tour-name').textContent = game.level.name;
  $('tour-index').textContent = 'Del ' + pad(index + 1) + ' / ' + pad(roofs.length);
  $('tour-info').textContent = tip;
  $('prev-roof').disabled = index === 0;
  $('next-roof').disabled = index === roofs.length - 1;
  lastRender = -Infinity;
}
function previewRoof(t) {
  const roof = game.level.platforms[tourIndex];
  const offset = reducedMotion.matches ? 0 : Math.sin(t * .47) * 1.1;
  const x = roof.x + Math.min(6, roof.w * .48) + offset;
  const z = roof.z + roof.d * .5 + 3;
  const y = roof.y + 6.5;
  const yaw = Math.atan2(x - roof.x, z - roof.z);
  const pitch = -Math.atan2(y + .7 - roof.y, Math.hypot(x - roof.x, z - roof.z));
  world.setView({x,y,z,yaw,pitch,collected:game.player.collected}, 'tour', t);
}
function closeTour() {
  tourIndex = -1;
  renderState();
  $('preview').focus({preventScroll:true});
}
$('preview').addEventListener('click', () => {
  loadWorld();
  showRoof(0);
  renderState();
  $('next-roof').focus({preventScroll:true});
});
$('prev-roof').addEventListener('click', () => showRoof(tourIndex - 1));
$('next-roof').addEventListener('click', () => showRoof(tourIndex + 1));
$('tour-back').addEventListener('click', closeTour);
$('tour-start').addEventListener('click', begin);
$('start').addEventListener('click', begin);
$('pause').addEventListener('click', pause);
$('overlay-primary').addEventListener('click', () => game.state === 'paused' ? begin() : replay());
$('overlay-secondary').addEventListener('click', () => {
  resetRun();
  $('start').focus({ preventScroll: true });
});
$('help').addEventListener('click', () => {
  pause();
  $('guide').showModal();
});
$('close-guide').addEventListener('click', () => $('guide').close());
$('guide').addEventListener('click', e => { if (e.target === $('guide')) $('guide').close(); });
function fullscreenUI() {
  const active = !!document.fullscreenElement || expanded;
  $('fullscreen').innerHTML = icon(active ? 'collapse' : 'expand');
  const label = active ? 'Avslutt fullskjerm' : 'Fullskjerm';
  $('fullscreen').setAttribute('aria-label', label); $('fullscreen').title = label;
}
$('fullscreen').addEventListener('click', async () => {
  const el = $('console');
  if (expanded) { expanded = false; el.classList.remove('expanded'); }
  else if (document.fullscreenElement) { await document.exitFullscreen(); }
  else {
    try {
      if (!el.requestFullscreen) throw Error();
      await el.requestFullscreen();
    } catch { expanded = true; el.classList.add('expanded'); }
  }
  fullscreenUI();
});
document.addEventListener('fullscreenchange', fullscreenUI);
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && game.state === 'playing') pause(); });
document.addEventListener('mousemove', e => {
  if (game.state === 'playing' && document.pointerLockElement === canvas) {
    controls.lookX += e.movementX * .00225; controls.lookY += e.movementY * .00225;
  }
});
function installCameraDrag() {
  canvas.addEventListener('pointerdown', e => {
    if (game.state !== 'playing' || document.pointerLockElement === canvas || viewPointer !== null) return;
    if (e.pointerType === 'touch') document.documentElement.classList.add('touch');
    viewPointer = e.pointerId;
    pointerPosition = [e.clientX, e.clientY];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== viewPointer || document.pointerLockElement === canvas) return;
    controls.lookX += (e.clientX - pointerPosition[0]) * .0055;
    controls.lookY += (e.clientY - pointerPosition[1]) * .0055;
    pointerPosition = [e.clientX, e.clientY];
  });
  canvas.addEventListener('lostpointercapture', () => { viewPointer = null; });
}
installCameraDrag();
function stickMove(e) {
  const dx = e.clientX - stickOrigin[0], dy = e.clientY - stickOrigin[1];
  const scale = Math.max(25, Math.hypot(dx, dy));
  controls.strafe = dx / scale; controls.forward = -dy / scale;
  $('stick').firstElementChild.style.transform = 'translate(' + (controls.strafe * 22) + 'px,' + (-controls.forward * 22) + 'px)';
}
$('stick').addEventListener('pointerdown', e => {
  if (movePointer !== null) return;
  const b = $('stick').getBoundingClientRect();
  stickOrigin = [b.x + b.width / 2, b.y + b.height / 2];
  movePointer = e.pointerId; $('stick').setPointerCapture(e.pointerId); stickMove(e);
});
$('stick').addEventListener('pointermove', e => { if (e.pointerId === movePointer) stickMove(e); });
$('stick').addEventListener('lostpointercapture', () => {
  movePointer = null; controls.forward = controls.strafe = 0; $('stick').firstElementChild.style.transform = '';
});
$('touch-jump').addEventListener('pointerdown', e => {
  if (jumpPointer !== null) return;
  e.preventDefault();
  jumpPointer = e.pointerId;
  $('touch-jump').setPointerCapture(e.pointerId);
  controls.jump = true;
});
$('touch-jump').addEventListener('lostpointercapture', e => {
  if (jumpPointer === e.pointerId) jumpPointer = null;
});
$('touch-roll').addEventListener('pointerdown', e => { e.preventDefault(); controls.roll = true; });
if (matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');
window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') document.documentElement.classList.add('touch'); }, { passive: true });

const playingKeys = new Set(['KeyW','KeyA','KeyS','KeyD','Space','KeyE','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyR','KeyP','Escape']);
window.addEventListener('keydown', e => {
  if ($('guide').open) return;
  if (e.code === 'Escape' && expanded) { expanded = false; $('console').classList.remove('expanded'); fullscreenUI(); }
  if (tourIndex >= 0) {
    if (e.code === 'Escape') closeTour();
    if (e.code === 'ArrowRight') showRoof(tourIndex + 1);
    if (e.code === 'ArrowLeft') showRoof(tourIndex - 1);
    return;
  }
  if (game.state === 'ready' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
    e.preventDefault();
    selectCourse(courses.find(c => c !== game.level));
    return;
  }
  if (game.state === 'paused' && e.code === 'KeyP' && !e.repeat) { e.preventDefault(); begin(); return; }
  if (game.state !== 'playing' || !playingKeys.has(e.code)) return;
  e.preventDefault(); held.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Space') controls.jump = true;
  if (e.code === 'KeyE') controls.roll = true;
  if (e.code === 'KeyR') replay();
  if (e.code === 'KeyP' || e.code === 'Escape') pause();
});
window.addEventListener('keyup', e => { held.delete(e.code); });
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  previousFrame = 0;
});
function frame(now) {
  const dt = previousFrame ? Math.max(0, (now - previousFrame) / 1000) : 0;
  previousFrame = now;
  if (game.state === 'playing') {
    const down = code => held.has(code) ? 1 : 0;
    const input = {
      forward: controls.forward + (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0) - (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0),
      strafe: controls.strafe + down('KeyD') - down('KeyA'),
      lookX: controls.lookX + (down('ArrowRight') - down('ArrowLeft')) * 1.95 * Math.min(dt, .1),
      lookY: controls.lookY, jump: controls.jump, jumpHeld: held.has('Space') || jumpPointer !== null, roll: controls.roll
    };
    if (waitingForMove && (input.forward || input.strafe || input.jump || input.roll)) {
      waitingForMove = false;
      $('move-tip').hidden = true;
    }
    if (waitingForMove) {
      game.player.yaw -= input.lookX;
      game.player.pitch = Math.max(-1.35, Math.min(1.35, game.player.pitch - input.lookY));
    } else {
      game.step(dt, input);
    }
    controls.lookX = controls.lookY = 0; controls.jump = controls.roll = false;
    updateHud();
  }
  if (messageUntil && now > messageUntil) {
    $('event-message').classList.remove('shown');
    messageUntil = 0;
  }
  if (world && !document.hidden && (game.state === 'playing' || (tourIndex >= 0 && now - lastRender > 1000 / 30))) {
    if (tourIndex >= 0) previewRoof(now / 1000);
    else world.setView(game.player, game.state, now / 1000);
    world.render();
    lastRender = now;
  }
  requestAnimationFrame(frame);
}
updateSoundButton(); updateCourse(); renderState();
requestAnimationFrame(frame);
