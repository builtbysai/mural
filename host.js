'use strict';

const { Stage, Transport, defaultState, roomCode, autoGrid, tileRect, PIECES, clamp } = Mural;
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const hash = new URLSearchParams(location.hash.slice(1));
const room = (hash.get('room') || roomCode()).toUpperCase();
if (!hash.get('room')) history.replaceState(null, '', '#room=' + encodeURIComponent(room));
$('roomCode').textContent = room;

const storageKey = 'mural_host_' + room;
let state;
try { state = JSON.parse(localStorage.getItem(storageKey)); } catch {}
if (!state) {
  state = defaultState();
  state.playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
}
state.tiles ||= {};
const screens = new Map();
const cells = new Map();
let selectedCell = null;
let drag = null;
let lastScreenList = '';
let relay = '';
try { if (!params.has('local')) relay = localStorage.getItem('mural_relay') || ''; } catch {}
let transport;
let relayStart = 0;
const preview = new Stage($('preview'));
preview.onMediaError = message => {
  $('previewError').textContent = message;
  $('previewError').hidden = !message;
};
$('relayUrl').value = relay;

function setText(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}

function publish() {
  transport.send({ type: 'state', state });
  try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
}

function joinLink() {
  const url = new URL('join.html', location.href);
  url.searchParams.set('room', room);
  if (relay) url.searchParams.set('relay', relay);
  return url.href;
}

function renderJoinLink() {
  const url = joinLink();
  $('qrLink').href = $('openTile').href = url;
  try {
    const qr = qrcode(0, 'M');
    qr.addData(url, 'Byte');
    qr.make();
    $('qr').innerHTML = qr.createSvgTag(6, 24);
  } catch {
    $('qr').textContent = 'Use join link';
  }
}

let copyTimer;
$('copyJoin').onclick = async () => {
  clearTimeout(copyTimer);
  const url = joinLink();
  let copied = false;
  try {
    await navigator.clipboard.writeText(url);
    copied = true;
  } catch {
    const field = document.createElement('textarea');
    field.value = url;
    field.className = 'visually-hidden';
    document.body.append(field);
    field.select();
    copied = document.execCommand('copy');
    field.remove();
    $('copyJoin').focus();
  }
  if (!copied) {
    window.prompt('Copy this join link', url);
    return;
  }
  setText('copyJoin', 'Link copied');
  setText('copyStatus', 'Join link copied.');
  copyTimer = setTimeout(() => setText('copyJoin', 'Copy join link'), 1600);
};

function renderConnection() {
  const connected = transport.wsOpen;
  const failed = relay && !connected && Date.now() - relayStart > 5000;
  $('relayDot').className = 'signal' + (connected ? ' on' : failed ? ' fail' : '');
  setText('relayState', connected ? 'Relay connected. Other devices can join.'
    : failed ? 'Relay unavailable. Check its address in Connection settings.'
    : relay ? 'Connecting to relay…'
    : transport.bc ? 'Local room. Use another tab in this browser, or add a relay for other devices.'
    : 'This browser needs a relay to connect screens.');
}

function connect() {
  transport?.close();
  relayStart = Date.now();
  transport = new Transport(room, relay || null, onMessage);
  transport.onWsOpen = () => { renderConnection(); publish(); };
  renderConnection();
  publish();
}

$('relayForm').onsubmit = event => {
  event.preventDefault();
  const input = $('relayUrl');
  const url = input.value.trim();
  let valid = !url;
  if (url) {
    try {
      const parsed = new URL(url);
      valid = ['wss:', 'ws:'].includes(parsed.protocol) && !parsed.search && !parsed.hash &&
        !parsed.username && !parsed.password && (parsed.protocol === 'wss:' || location.protocol !== 'https:');
    } catch {}
  }
  if (!valid) {
    input.setCustomValidity('Enter a relay base address such as wss://your-relay.example.');
    input.reportValidity();
    return;
  }
  relay = url;
  if (params.has('local')) {
    const current = new URL(location.href);
    current.searchParams.delete('local');
    history.replaceState(null, '', current);
  }
  try { localStorage.setItem('mural_relay', relay); } catch {}
  connect();
  renderJoinLink();
};
$('relayUrl').oninput = event => event.target.setCustomValidity('');
$('newRoom').onclick = () => location.assign(location.pathname + location.search + '#room=' + roomCode());
addEventListener('hashchange', () => location.reload());

function online(screen) {
  return screen && Date.now() - screen.lastSeen < 8000;
}

function idAtCell(cell) {
  return Object.keys(state.tiles).find(id => state.tiles[id].cell === cell);
}

function nextFreeCell() {
  const used = new Set(Object.values(state.tiles).map(tile => tile.cell));
  let cell = 0;
  while (used.has(cell)) cell++;
  return cell;
}

function fitGrid() {
  if (!state.grid.auto) return;
  const live = [...screens].filter(([, screen]) => online(screen));
  if (!live.length) return;
  // Keep assigned positions so a returning screen gets its previous slice.
  const capacity = Math.max(...live.map(([id]) => state.tiles[id].cell + 1));
  Object.assign(state.grid, autoGrid(capacity, state.wall));
}

function onMessage(message) {
  const { id } = message;
  if (message.type === 'hello' && typeof id === 'string') {
    const previous = screens.get(id);
    if (online(previous) && previous.from !== message._from) {
      transport.send({ type: 'reid', to: message._from, newId: crypto.randomUUID?.() || Math.random().toString(36).slice(2) });
      return;
    }
    screens.set(id, {
      w: Number(message.w) || 0, h: Number(message.h) || 0,
      from: message._from, lastSeen: Date.now()
    });
    if (!Object.hasOwn(state.tiles, id)) {
      Object.defineProperty(state.tiles, id, {
        value: { cell: nextFreeCell(), dx: 0, dy: 0, scale: 1 },
        enumerable: true, writable: true, configurable: true
      });
    }
    fitGrid();
    updateWall();
  } else if (message.type === 'alive') {
    const screen = screens.get(id);
    if (screen?.from === message._from) screen.lastSeen = Date.now();
  } else if (message.type === 'bye') {
    const screen = screens.get(id);
    if (screen?.from === message._from) screen.lastSeen = 0;
  } else if (message.type === 'ping') {
    transport.send({ type: 'pong', to: id, t0: message.t0, hostNow: Date.now() });
  } else if (message.type === 'cal' && screens.get(id)?.from === message._from) {
    const values = [message.dx, message.dy, message.scale];
    if (values.every(Number.isFinite)) {
      const [dx, dy, scale] = values;
      Object.assign(state.tiles[id], { dx, dy, scale: clamp(scale, .8, 1.25) });
      publish();
      renderCalibration();
    }
  } else if (message.type === 'needState') {
    publish();
  }
}

function renderScreenList() {
  const items = [...screens].map(([id, screen], i) => ({
    id, i, on: Boolean(online(screen)), w: screen.w, h: screen.h, cell: state.tiles[id].cell
  }));
  const count = items.filter(item => item.on).length;
  setText('tileCount', count ? count + (count === 1 ? ' screen connected' : ' screens connected') : 'No screens connected');
  setText('wallHint', count ? 'Select a screen to fine-tune its slice.' : 'Connect a screen to place it here.');
  $('tilesEmpty').hidden = !!items.length;
  const total = state.grid.cols * state.grid.rows;
  const signature = JSON.stringify([total, items]);
  if (signature === lastScreenList) return;
  lastScreenList = signature;
  const focusedId = document.activeElement?.dataset.screen;
  $('tileRows').replaceChildren(...items.map(item => {
    const li = document.createElement('li');
    li.className = 'screen-row';
    const description = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = 'Screen ' + (item.i + 1) + (item.on ? '' : ' · Disconnected');
    const dimensions = document.createElement('small');
    dimensions.textContent = item.w + ' × ' + item.h + ' · ' + (item.h > item.w ? 'Portrait' : 'Landscape');
    description.append(name, dimensions);
    const position = document.createElement('select');
    position.dataset.screen = item.id;
    position.setAttribute('aria-label', 'Position for screen ' + (item.i + 1));
    if (item.cell >= total) position.add(new Option('Outside grid', '', true, true));
    for (let cell = 0; cell < total; cell++) position.add(new Option('Position ' + (cell + 1), cell, false, cell === item.cell));
    position.onchange = () => {
      const cell = Number(position.value);
      const other = idAtCell(cell);
      if (other && other !== item.id) state.tiles[other].cell = state.tiles[item.id].cell;
      state.tiles[item.id].cell = cell;
      selectedCell = cell;
      updateWall();
    };
    li.append(description, position);
    return li;
  }));
  if (focusedId) [...$('tileRows').querySelectorAll('select')].find(select => select.dataset.screen === focusedId)?.focus();
}

function renderCells() {
  const total = state.grid.cols * state.grid.rows;
  for (const [cell, button] of cells) {
    if (cell >= total) { button.remove(); cells.delete(cell); }
  }
  for (let cell = 0; cell < total; cell++) {
    let button = cells.get(cell);
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.dataset.cell = cell;
      button.setAttribute('aria-controls', 'arrangeTools');
      const label = document.createElement('span');
      label.className = 'cell-label';
      button.append(label);
      cells.set(cell, button);
      $('cells').append(button);
    }
    const id = idAtCell(cell);
    const status = id ? online(screens.get(id)) ? '' : ' disconnected' : ' empty';
    button.className = 'cell' + (id ? ' ready' : '') + (id && status ? ' offline' : '');
    button.disabled = !id;
    button.setAttribute('aria-label', 'Position ' + (cell + 1) + status);
    button.setAttribute('aria-pressed', String(selectedCell === cell));
    button.firstChild.textContent = String(cell + 1) + (id && status ? ' · Offline' : '');
    const r = tileRect(state, cell);
    const percent = (value, total) => 100 * value / total + '%';
    Object.assign(button.style, {
      left: percent(r.x, state.wall.w), top: percent(r.y, state.wall.h),
      width: percent(r.w, state.wall.w), height: percent(r.h, state.wall.h)
    });
  }
}

function renderBezel() {
  const { cols, rows } = state.grid;
  const { w, h } = state.wall;
  const rect = tileRect(state, 0);
  const gap = state.bezel;
  const stripe = (direction, slice, size) => {
    const edge = 100 * slice / size;
    const next = 100 * (slice + gap) / size;
    return `repeating-linear-gradient(to ${direction}, transparent 0 ${edge}%, #171a16 ${edge}% ${next}%)`;
  };
  const stripes = [];
  if (gap && cols > 1) stripes.push(stripe('right', rect.w, w));
  if (gap && rows > 1) stripes.push(stripe('bottom', rect.h, h));
  $('bezelMask').style.backgroundImage = stripes.join(', ');
}

function renderCalibration() {
  const id = idAtCell(selectedCell);
  const tile = id ? state.tiles[id] : null;
  $('calibration').disabled = !tile;
  setText('selName', tile ? 'Position ' + (selectedCell + 1) : 'Select a screen to fine-tune');
  for (const [field, value, suffix] of [
    ['dx', tile?.dx ?? 0, ' px'], ['dy', tile?.dy ?? 0, ' px'], ['sc', Math.round((tile?.scale ?? 1) * 100), '%']
  ]) {
    $(field).value = value;
    setText(field + 'Val', value + suffix);
  }
}

function updateWall(save = true) {
  const { w, h } = state.wall;
  const { cols, rows, auto } = state.grid;
  $('previewWrap').style.setProperty('--wall-ratio', w + '/' + h);
  $('previewWrap').style.setProperty('--wall-limit', Math.round(530 * w / h) + 'px');
  $('aspect').value = ['1920x1080', '1600x1200', '1200x1200', '1080x1920'].find(v => v === w + 'x' + h) || '';
  $('wallW').value = w;
  $('wallH').value = h;
  $('cols').value = cols;
  $('rows').value = rows;
  $('autoGrid').checked = auto;
  const max = Math.min(160, cols > 1 ? Math.floor((w - cols) / (cols - 1)) : 160,
    rows > 1 ? Math.floor((h - rows) / (rows - 1)) : 160);
  $('bezel').max = max;
  state.bezel = Math.min(max, state.bezel);
  $('bezel').value = state.bezel;
  setText('wallSize', w + ' × ' + h + ' px');
  setText('gridSize', cols + ' × ' + rows + ' grid');
  setText('bezelVal', state.bezel + ' px');
  if (selectedCell >= cols * rows) selectedCell = null;
  renderBezel();
  renderCells();
  renderCalibration();
  renderScreenList();
  preview.setState(state, -1);
  if (save) publish();
}
$('aspect').onchange = () => {
  if (!$('aspect').value) { $('wallW').focus(); return; }
  const [w, h] = $('aspect').value.split('x').map(Number);
  state.wall = { w, h };
  fitGrid();
  updateWall();
};
$('wallW').onchange = $('wallH').onchange = () => {
  state.wall = {
    w: clamp(Math.round(+$('wallW').value) || state.wall.w, 200, 8000),
    h: clamp(Math.round(+$('wallH').value) || state.wall.h, 200, 8000)
  };
  fitGrid();
  updateWall();
};
$('cols').onchange = $('rows').onchange = () => {
  state.grid = {
    cols: clamp(Math.round(+$('cols').value) || state.grid.cols, 1, 12),
    rows: clamp(Math.round(+$('rows').value) || state.grid.rows, 1, 12), auto: false
  };
  updateWall();
};
$('autoGrid').onchange = () => { state.grid.auto = $('autoGrid').checked; fitGrid(); updateWall(); };
$('bezel').oninput = () => { state.bezel = +$('bezel').value; updateWall(); };

function selectCell(button) {
  selectedCell = Number(button.dataset.cell);
  $('arrangeTools').open = true;
  renderCells();
  renderCalibration();
}
$('cells').onclick = event => {
  const button = event.target.closest('button:not(:disabled)');
  if (button) selectCell(button);
};
$('cells').onpointerdown = event => {
  const button = event.target.closest('button:not(:disabled)');
  if (!button || event.button !== 0) return;
  const tile = state.tiles[idAtCell(+button.dataset.cell)];
  drag = { tile, x: event.clientX, y: event.clientY, dx: tile.dx, dy: tile.dy };
  button.setPointerCapture(event.pointerId);
  selectCell(button);
};
$('cells').onpointermove = event => {
  if (!drag) return;
  const scale = $('previewWrap').clientWidth / state.wall.w;
  drag.tile.dx = Math.round(drag.dx + (event.clientX - drag.x) / scale);
  drag.tile.dy = Math.round(drag.dy + (event.clientY - drag.y) / scale);
  renderCalibration();
  publish();
};
$('cells').onlostpointercapture = () => { drag = null; };
for (const [field, prop, factor] of [['dx', 'dx', 1], ['dy', 'dy', 1], ['sc', 'scale', 100]]) {
  $(field).oninput = () => {
    const tile = state.tiles[idAtCell(selectedCell)];
    if (!tile) return;
    tile[prop] = +$(field).value / factor;
    renderCalibration();
    publish();
  };
}
$('resetCal').onclick = () => {
  const tile = state.tiles[idAtCell(selectedCell)];
  if (!tile) return;
  Object.assign(tile, { dx: 0, dy: 0, scale: 1 });
  renderCalibration();
  publish();
};

const allKinds = ['piece', 'image', 'video', 'url', 'pattern'];
for (const [id, piece] of Object.entries(PIECES)) $('pieceSel').add(new Option(piece.name, id));
$('kind').value = state.content.kind;
$('pieceSel').value = state.content.piece || 'tide';
const urlFields = { image: 'imgUrl', video: 'vidUrl', url: 'webUrl' };
if (urlFields[state.content.kind]) $(urlFields[state.content.kind]).value = state.content.url || '';

function sourceStatus(message = '') {
  setText('sourceStatus', message);
  $('sourceStatus').hidden = !message;
}
function renderSourceControls() {
  const kind = $('kind').value;
  for (const key of allKinds) $('pane-' + key).hidden = key !== kind;
  sourceStatus(kind === state.content.kind ? '' : 'Choose a source to replace the current picture.');
}
function renderPlayback() {
  setText('playLabel', state.playing ? 'Pause' : 'Play');
  $('playIcon').classList.toggle('play', !state.playing);
  $('playBtn').disabled = $('restartBtn').disabled = !['piece', 'video'].includes(state.content.kind);
}
function showContent(content) {
  state.content = { piece: $('pieceSel').value, url: '', dataUrl: '', ...content };
  state.epoch = Date.now();
  state.freezeT = 0;
  state.playing = true;
  preview.setState(state, -1);
  renderPlayback();
  renderSourceControls();
  publish();
}
$('kind').onchange = () => {
  const kind = $('kind').value;
  if (kind === 'piece' || kind === 'pattern') showContent({ kind });
  else renderSourceControls();
};
$('pieceSel').onchange = () => showContent({ kind: 'piece' });
for (const [kind, form] of [['image', 'imageForm'], ['video', 'pane-video'], ['url', 'pane-url']]) {
  $(form).onsubmit = event => {
    event.preventDefault();
    const input = $(urlFields[kind]);
    const url = new URL(input.value);
    if (!['https:', 'http:'].includes(url.protocol)) {
      input.setCustomValidity('Use an http or https URL.');
      input.reportValidity();
      return;
    }
    showContent({ kind, url: url.href });
  };
  $(urlFields[kind]).oninput = event => event.target.setCustomValidity('');
}
$('imgFile').onchange = async event => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/') || file.size > 3 * 1024 * 1024) {
    sourceStatus('Choose an image under 3 MB, or enter an image URL.');
    input.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if ($('kind').value === 'image' && input.files[0] === file) showContent({ kind: 'image', dataUrl: reader.result });
  };
  reader.onerror = () => sourceStatus('The file could not be read. Choose it again or use a URL.');
  reader.readAsDataURL(file);
};
$('webReload').onclick = () => {
  if (state.content.kind !== 'url') return;
  preview.reload();
  transport.send({ type: 'reload' });
};
$('playBtn').onclick = () => {
  if (state.playing) state.freezeT = (Date.now() - state.epoch) / 1000;
  else state.epoch = Date.now() - (state.freezeT || 0) * 1000;
  state.playing = !state.playing;
  renderPlayback();
  publish();
};
$('restartBtn').onclick = () => {
  state.epoch = Date.now();
  state.freezeT = 0;
  state.playing = true;
  renderPlayback();
  publish();
};

renderJoinLink();
renderSourceControls();
renderPlayback();
updateWall(false);
connect();
setInterval(() => transport.send({ type: 'sync', hostNow: Date.now() }), 2000);
setInterval(() => { renderConnection(); renderScreenList(); renderCells(); }, 1000);
new ResizeObserver(() => preview.setState(state, -1)).observe($('preview'));
