'use strict';

const state = Mural.defaultState();
state.playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = new Mural.Stage(document.getElementById('stage'));
const selector = document.getElementById('pieceSel');
const playback = document.getElementById('playBtn');
for (const [id, piece] of Object.entries(Mural.PIECES)) selector.add(new Option(piece.name, id));
selector.onchange = () => {
  state.content.piece = selector.value;
  state.epoch = Date.now();
  state.freezeT = 0;
  stage.setState(state, -1);
};
playback.onclick = () => {
  if (state.playing) state.freezeT = stage.contentTime();
  else state.epoch = Date.now() - state.freezeT * 1000;
  state.playing = !state.playing;
  playback.textContent = state.playing ? 'Pause' : 'Play';
};
playback.textContent = state.playing ? 'Pause' : 'Play';
stage.setState(state, -1);
