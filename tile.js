'use strict';

const { Stage, Transport } = Mural;
const $ = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
let room = (query.get('room') || '').toUpperCase();
let relay = query.get('relay') || '';
let tileId = sessionStorage.getItem('mural_tile_id_tab') || localStorage.getItem('mural_tile_id');
if (!tileId) {
  tileId = crypto.randomUUID?.() || Math.random().toString(36).slice(2);
  localStorage.setItem('mural_tile_id', tileId);
}
$('linkedRoom').hidden = !room;
$('codeEntry').hidden = $('manualRelay').hidden = !!room;
$('codeInput').required = !room;
$('roomLabel').textContent = room;
$('relayInput').value = relay;

const stage = new Stage($('stage'));
let state = null;
let transport;
let host = null;
let stateHost = null;
let lastHostAt = 0;
let connected = false;
let connectTime = 0;
let wakeLock;
let toolHintTimer;
stage.onMediaError = message => {
  $('tileNotice').textContent = message;
  $('tileNotice').hidden = !message;
};

function assignment() { return state?.tiles?.[tileId]; }

function showWaiting(title, message, retry = false) {
  const entering = $('waiting').hidden;
  connected = false;
  $('waiting').hidden = false;
  $('tileTools').hidden = $('tileSurface').hidden = $('hud').hidden = true;
  $('tileTools').setAttribute('aria-expanded', 'false');
  if ($('waitTitle').textContent !== title) $('waitTitle').textContent = title;
  if ($('tileStatus').textContent !== message) $('tileStatus').textContent = message;
  $('retry').hidden = !retry;
  if (entering) $('waitTitle').focus();
}

function revealTools() {
  $('tileTools').classList.add('revealed');
  clearTimeout(toolHintTimer);
  toolHintTimer = setTimeout(() => $('tileTools').classList.remove('revealed'), 2500);
}
function applyState() {
  if (!host || stateHost !== host) return;
  const tile = assignment();
  if (!tile || tile.cell < 0 || tile.cell >= state.grid.cols * state.grid.rows) {
    showWaiting('Waiting for a position', 'On the host, choose a position for this screen or expand the grid.');
    return;
  }
  const moveFocus = $('waiting').contains(document.activeElement);
  $('waiting').hidden = true;
  $('tileTools').hidden = $('tileSurface').hidden = false;
  stage.setState(state, tile.cell, tile);
  $('hudTitle').textContent = 'Position ' + (tile.cell + 1);
  $('hudSub').textContent = 'Row ' + (Math.floor(tile.cell / state.grid.cols) + 1) +
    ', column ' + (tile.cell % state.grid.cols + 1);
  if (!connected) {
    if (moveFocus) $('tileTools').focus({ preventScroll: true });
    revealTools();
  }
  connected = true;
}

function sendHello() {
  transport?.send({ type: 'hello', id: tileId, w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1 });
}
function ping() { transport?.send({ type: 'ping', id: tileId, t0: Date.now() }); }
function heard(from) {
  const changed = host !== from;
  host = from;
  lastHostAt = Date.now();
  return changed;
}
function onMessage(message, channel) {
  if (message.type === 'state') {
    state = message.state;
    stateHost = message._from;
    // A relay can hand out cached state even when no host is present.
    if (channel === 'bc' && heard(message._from)) sendHello();
    applyState();
  } else if (message.type === 'sync') {
    const changed = heard(message._from);
    stage.clock.addBeacon(message.hostNow, Date.now());
    if (changed || !connected) sendHello();
    applyState();
  } else if (message.type === 'pong' && message.to === tileId) {
    if (heard(message._from)) sendHello();
    stage.clock.addPong(message.t0, message.hostNow, Date.now());
    applyState();
  } else if (message.type === 'reid' && message.to === transport.me) {
    tileId = message.newId;
    sessionStorage.setItem('mural_tile_id_tab', tileId);
    sendHello();
  } else if (message.type === 'reload' && message._from === host && connected) {
    stage.reload();
  }
}

function findHost() {
  connectTime = Date.now();
  showWaiting('Finding the host', 'Keep the host page open while this screen connects.');
  sendHello();
  ping();
}
function connect() {
  transport?.close();
  transport = new Transport(room, relay || null, onMessage);
  transport.onWsOpen = () => { sendHello(); ping(); };
  findHost();
}
setInterval(() => {
  if (!transport) return;
  transport.send({ type: 'alive', id: tileId });
  ping();
  if (host && Date.now() - lastHostAt <= 7000) return;
  host = null;
  if (Date.now() - connectTime > 4700) {
    const message = relay && !transport.wsOpen
      ? 'Couldn’t reach the relay. Check your network or scan a fresh code from the host.'
      : relay
        ? 'No host is responding. Check the room code and keep the host page open.'
        : 'No host is responding in this browser. On another device, scan the host’s QR after it connects to a relay.';
    showWaiting('Host unavailable', message, true);
  }
  sendHello();
}, 2500);

async function keepAwake() {
  if (!transport || document.visibilityState !== 'visible' || (wakeLock && !wakeLock.released)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { keepAwake(); sendHello(); }
});
addEventListener('pagehide', () => transport?.send({ type: 'bye', id: tileId }));
addEventListener('pageshow', event => { if (event.persisted) sendHello(); });

async function fullscreen(report = false) {
  try {
    if (!document.fullscreenElement) {
      if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else if (document.documentElement.webkitRequestFullscreen) await document.documentElement.webkitRequestFullscreen();
      else throw new Error();
    }
    $('fullscreenStatus').hidden = true;
  } catch {
    if (!report) return;
    $('fullscreenStatus').textContent = /iPhone/.test(navigator.userAgent)
      ? 'To hide Safari’s bars, add this page to the Home Screen and open it from there.'
      : 'Fullscreen is unavailable in this browser window.';
    $('fullscreenStatus').hidden = false;
  }
}
$('joinForm').onsubmit = event => {
  event.preventDefault();
  if (!$('codeEntry').hidden) {
    room = $('codeInput').value.trim().toUpperCase();
    relay = $('relayInput').value.trim();
    if (relay && !/^wss?:\/\//i.test(relay)) {
      $('relayInput').setCustomValidity('Enter a WebSocket address beginning with wss://.');
      $('relayInput').reportValidity();
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('room', room);
    if (relay) url.searchParams.set('relay', relay);
    history.replaceState(null, '', url);
  }
  $('waitCode').textContent = room;
  $('joinScreen').hidden = true;
  connect();
  fullscreen();
  keepAwake();
};
$('relayInput').oninput = event => event.target.setCustomValidity('');
$('retry').onclick = connect;

function toggleTools(open) {
  $('hud').hidden = !open;
  $('tileTools').setAttribute('aria-expanded', String(open));
  if (open) $('closeTools').focus();
  else {
    $('tileTools').focus();
    revealTools();
  }
}
$('tileSurface').onclick = () => toggleTools($('hud').hidden);
$('tileSurface').onpointermove = revealTools;
$('tileTools').onclick = () => toggleTools($('hud').hidden);
$('closeTools').onclick = () => toggleTools(false);
addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('hud').hidden) toggleTools(false);
});
document.querySelectorAll('[data-nudge]').forEach(button => {
  button.onclick = () => {
    const tile = assignment();
    if (!tile || !connected) return;
    const [dx, dy] = button.dataset.nudge.split(',').map(Number);
    tile.dx = (tile.dx || 0) + dx;
    tile.dy = (tile.dy || 0) + dy;
    transport.send({ type: 'cal', id: tileId, dx: tile.dx, dy: tile.dy, scale: tile.scale || 1 });
    applyState();
  };
});
$('hudFs').onclick = () => fullscreen(true);
$('hudLeave').onclick = () => location.assign('join.html');
let resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { sendHello(); if (connected) applyState(); }, 150);
});
