'use strict';

const { Stage, defaultState, clamp, tileRect } = Mural;
const $ = id => document.getElementById(id);
const state = defaultState();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
state.playing = !reducedMotion.matches;
const help = $('demoHelp').textContent;
let stages = [];
const wall = $('wall');

function layout() {
  const { cols, rows } = state.grid;
  const rect = tileRect(state, 0);
  wall.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
  // Let the simulated hardware spacing follow the bezel control as well.
  wall.style.gap = clamp(state.bezel / state.wall.w * wall.clientWidth, 3, 22) + 'px';
  for (const child of wall.children) child.style.aspectRatio = rect.w + '/' + rect.h;
  const count = cols * rows + (cols * rows === 1 ? ' simulated screen' : ' simulated screens');
  if ($('demoCount').textContent !== count) $('demoCount').textContent = count;
  $('bezelVal').textContent = state.bezel + ' px';
}

function updateStages() {
  layout();
  stages.forEach((stage, cell) => stage.setState(state, cell));
}

function rebuild() {
  const cols = clamp(Math.round(+$('cols').value) || 2, 1, 6);
  const rows = clamp(Math.round(+$('rows').value) || 2, 1, 6);
  $('cols').value = cols;
  $('rows').value = rows;
  state.grid = { cols, rows, auto: false };
  for (const stage of stages) stage.destroy();
  wall.replaceChildren();
  stages = Array.from({ length: cols * rows }, (_, cell) => {
    const tile = document.createElement('div');
    tile.className = 'demo-tile';
    const picture = document.createElement('div');
    picture.className = 'tile-picture';
    const label = document.createElement('span');
    label.className = 'cell-label';
    label.textContent = cell + 1;
    tile.append(picture, label);
    wall.append(tile);
    const stage = new Stage(picture);
    stage.onMediaError = message => {
      if (!cell) $('demoHelp').textContent = message || help;
    };
    return stage;
  });
  updateStages();
}

function playback() {
  $('playBtn').disabled = state.content.kind !== 'piece';
  $('playBtn').textContent = state.playing ? 'Pause' : 'Play';
}

$('cols').onchange = $('rows').onchange = rebuild;
$('bezel').oninput = () => {
  state.bezel = +$('bezel').value;
  updateStages();
};
$('content').onchange = () => {
  const [kind, piece] = $('content').value.split(':');
  state.content = { kind, piece, url: '', dataUrl: '' };
  if (kind === 'image') state.content.url = 'artwork/alignment-print.webp';
  state.epoch = Date.now();
  state.freezeT = 0;
  playback();
  updateStages();
};
$('playBtn').onclick = () => {
  if (state.playing) state.freezeT = (Date.now() - state.epoch) / 1000;
  else state.epoch = Date.now() - state.freezeT * 1000;
  state.playing = !state.playing;
  playback();
};
$('liveTest').href = 'index.html?local=1#room=' + Mural.roomCode();
new ResizeObserver(updateStages).observe(wall);
rebuild();
playback();
