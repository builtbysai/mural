/* Mural engine — shared by host, join, and demo pages.
   Zero dependencies. Content is rendered in "wall coordinates" (the full
   picture, wall.w x wall.h px); each tile shows one window of it. */
(function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TAU = Math.PI * 2;

  /* ---------------- built-in generative pieces ----------------
     Each piece is a pure function of t (seconds). Every device computes
     the same frame from the shared epoch, so tiles stay in perfect sync
     with zero streaming. Pieces loop seamlessly at `period`. */

  function drawTide(ctx, W, H, t) {
    const P = 24, ph = (t % P) / P * TAU;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1026'); g.addColorStop(0.55, '#12294d'); g.addColorStop(1, '#0a1a33');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const rows = 26;
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const yBase = H * (0.06 + 0.9 * v);
      const amp = H * (0.012 + 0.05 * v);
      const hue = 190 + 70 * v + 18 * Math.sin(ph + v * 3);
      ctx.beginPath();
      const steps = 90;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps, x = u * W;
        const y = yBase
          + Math.sin(u * 5.2 + ph * 1 + v * 4.0) * amp
          + Math.sin(u * 11.7 - ph * 2 + v * 7.0) * amp * 0.38
          + Math.sin(u * 2.3 + ph * 1 + v * 2.0) * amp * 0.6;
        s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `hsla(${hue},85%,${58 + 14 * Math.sin(ph * 2 + v * 6)}%,${0.25 + 0.6 * v})`;
      ctx.lineWidth = Math.max(1.2, H * 0.0022 * (0.6 + v));
      ctx.stroke();
    }
    // travelling highlight: a soft band of light crossing the wall
    const bx = ((t % P) / P) * (W * 1.4) - W * 0.2;
    const lg = ctx.createLinearGradient(bx - W * 0.16, 0, bx + W * 0.16, 0);
    lg.addColorStop(0, 'rgba(255,220,150,0)');
    lg.addColorStop(0.5, 'rgba(255,220,150,0.10)');
    lg.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);
  }

  function drawBloom(ctx, W, H, t) {
    const P = 30, ph = (t % P) / P * TAU;
    ctx.fillStyle = '#12081f'; ctx.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.46;
    const layers = 5;
    for (let L = layers - 1; L >= 0; L--) {
      const f = 1 - L / layers;
      const petals = 5 + L * 2;
      const rot = ph * (L % 2 ? -1 : 1) * (0.5 + L * 0.22) + L * 0.7;
      const rad = R * (0.25 + 0.75 * f) * (1 + 0.06 * Math.sin(ph * 3 + L));
      ctx.beginPath();
      const steps = 240;
      for (let s = 0; s <= steps; s++) {
        const a = s / steps * TAU;
        const rr = rad * (0.72 + 0.28 * Math.cos(a * petals + rot * 2));
        const x = cx + Math.cos(a + rot) * rr * (W / Math.min(W, H)) * 0.92;
        const y = cy + Math.sin(a + rot) * rr;
        s === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = `hsla(${285 + L * 22},80%,${26 + L * 8}%,0.55)`;
      ctx.fill();
      ctx.strokeStyle = `hsla(${300 + L * 18},90%,72%,0.8)`;
      ctx.lineWidth = Math.max(1, H * 0.0016);
      ctx.stroke();
    }
    // orbiting sparks
    for (let i = 0; i < 42; i++) {
      const a = ph * (1 + (i % 5) * 0.35) + i * 2.39996;
      const rr = R * (0.35 + 0.6 * ((i * 37 % 100) / 100));
      const x = cx + Math.cos(a) * rr * (W / Math.min(W, H)) * 0.92;
      const y = cy + Math.sin(a) * rr;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.2, H * 0.0035 * (0.5 + (i % 3) * 0.4)), 0, TAU);
      ctx.fillStyle = `hsla(${45 + (i % 4) * 12},95%,72%,0.85)`;
      ctx.fill();
    }
  }

  const PIECES = {
    tide: { name: 'Tide Lines', period: 24, draw: drawTide },
    bloom: { name: 'Bloom', period: 30, draw: drawBloom },
  };

  /* ---------------- test pattern (drawn in wall coords) ---------------- */
  function drawPattern(ctx, W, H, grid) {
    ctx.fillStyle = '#101014'; ctx.fillRect(0, 0, W, H);
    const step = 100;
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += step) {
      ctx.strokeStyle = x % 500 === 0 ? 'rgba(120,200,255,0.55)' : 'rgba(120,200,255,0.18)';
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += step) {
      ctx.strokeStyle = y % 500 === 0 ? 'rgba(120,200,255,0.55)' : 'rgba(120,200,255,0.18)';
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,210,90,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, H); ctx.moveTo(W, 0); ctx.lineTo(0, H); ctx.stroke();
    ctx.strokeStyle = '#ff5d8f'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.3, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W / 2 - 60, H / 2); ctx.lineTo(W / 2 + 60, H / 2);
    ctx.moveTo(W / 2, H / 2 - 60); ctx.lineTo(W / 2, H / 2 + 60); ctx.stroke();
    if (grid) {
      const { cols, rows } = grid;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let c = 0; c < cols * rows; c++) {
        const r = tileRect({ wall: { w: W, h: H }, grid, bezel: 0 }, c);
        ctx.font = `700 ${Math.round(Math.min(r.w, r.h) * 0.34)}px system-ui, sans-serif`;
        ctx.fillText(String(c + 1), r.x + r.w / 2, r.y + r.h / 2);
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `600 ${Math.round(H * 0.028)}px system-ui, sans-serif`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText('MURAL TEST PATTERN — lines should continue across screens', 24, 18);
  }

  /* ---------------- slicing math ----------------
     The wall picture is wall.w x wall.h. `bezel` wall-px of picture are
     hidden between adjacent screens, so each screen's window is offset
     by (tile size + bezel) per step. Windows + bezel gaps tile the
     picture exactly. */
  function tileRect(state, cell) {
    const { cols, rows } = state.grid;
    const b = state.bezel || 0;
    const tw = (state.wall.w - b * (cols - 1)) / cols;
    const th = (state.wall.h - b * (rows - 1)) / rows;
    const cx = cell % cols, cy = Math.floor(cell / cols);
    return { x: cx * (tw + b), y: cy * (th + b), w: tw, h: th, cx, cy };
  }

  function autoGrid(n, wall) {
    n = Math.max(1, n);
    const A = wall.w / wall.h;
    let best = { cols: n, rows: 1, err: 1e9 };
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const err = Math.abs(Math.log((cols / rows) / A)) + (cols * rows - n) * 0.35;
      if (err < best.err) best = { cols, rows, err };
    }
    return { cols: best.cols, rows: best.rows };
  }

  /* ---------------- clock sync ----------------
     Tiles estimate (hostNow - localNow) from ping/pong round trips and
     host sync beacons; content time = localNow + offset - epoch. */
  class ClockSync {
    constructor() { this.samples = []; this.offset = 0; }
    addPong(t0, hostNow, t1) {
      const rtt = t1 - t0;
      if (rtt < 0 || rtt > 2000) return;
      this._push(hostNow + rtt / 2 - t1);
    }
    addBeacon(hostNow, recvAt) { this._push(hostNow - recvAt); }
    _push(off) {
      this.samples.push(off);
      if (this.samples.length > 9) this.samples.shift();
      const s = [...this.samples].sort((a, b) => a - b);
      this.offset = s[Math.floor(s.length / 2)];
    }
    hostNow() { return Date.now() + this.offset; }
  }

  /* ---------------- transport ----------------
     BroadcastChannel (same browser, zero backend) + optional WebSocket
     relay (see relay/worker.js). Both carry the same JSON messages. */
  class Transport {
    constructor(room, relayUrl, onMsg) {
      this.room = room; this.onMsg = onMsg; this.ws = null; this.wsOpen = false; this.closed = false;
      this.bc = ('BroadcastChannel' in window) ? new BroadcastChannel('mural:' + room) : null;
      if (this.bc) this.bc.onmessage = e => { if (e.data && e.data._from !== this.me) onMsg(e.data, 'bc'); };
      this.me = Math.random().toString(36).slice(2, 9);
      if (relayUrl) this._connectWs(relayUrl);
    }
    _connectWs(url) {
      if (this.closed) return;
      const base = url.replace(/\/$/, '');
      const full = base + '/room/' + encodeURIComponent(this.room);
      let ws;
      try { ws = new WebSocket(full); } catch { return; }
      this.ws = ws;
      ws.onopen = () => { this.wsOpen = true; if (this.onWsOpen) this.onWsOpen(); };
      ws.onmessage = e => {
        try { const m = JSON.parse(e.data); if (m._from !== this.me) this.onMsg(m, 'ws'); } catch {}
      };
      ws.onclose = () => {
        this.wsOpen = false;
        if (!this.closed) this.retry = setTimeout(() => this._connectWs(url), 2500);
      };
      ws.onerror = () => { try { ws.close(); } catch {} };
    }
    close() {
      this.closed = true;
      clearTimeout(this.retry);
      this.bc?.close();
      this.ws?.close();
    }
    send(obj) {
      obj._from = this.me;
      if (this.bc) { try { this.bc.postMessage(obj); } catch {} }
      if (this.ws && this.wsOpen) { try { this.ws.send(JSON.stringify(obj)); } catch {} }
    }
  }

  /* ---------------- stage renderer ----------------
     Renders `state` content into an element, showing tile `cell`
     (cell = -1 renders the whole wall, used by host preview / demo). */
  class Stage {
    constructor(el) {
      this.el = el;
      // Respect host-page positioning (absolute/fixed stages); only
      // establish a containing block when the element is static.
      if (getComputedStyle(el).position === 'static') {
        el.style.position = 'relative';
        if (!el.style.width) el.style.width = '100%';
        if (!el.style.height) el.style.height = '100%';
      }
      el.style.overflow = 'hidden';
      el.style.background = '#000';
      this.node = null; this.kind = null; this.source = null;
      this.state = null; this.cell = -1; this.cal = { dx: 0, dy: 0, scale: 1 };
      this.clock = new ClockSync();
      this._raf = null; this._lastVidCheck = 0;
      this._loop = this._loop.bind(this);
    }
    setState(state, cell, cal) {
      this.state = state; this.cell = cell;
      if (cal) this.cal = cal;
      const c = state.content;
      const source = this.source;
      if (!source || c.kind !== source.kind || c.url !== source.url ||
          c.piece !== source.piece || c.dataUrl !== source.dataUrl) {
        this.source = { ...c };
        this._build();
      }
      this._layout();
      if (!this._raf) this._raf = requestAnimationFrame(this._loop);
    }
    reload() {
      if (!this.state) return;
      this._build();
      this._layout();
    }
    contentTime() {
      const s = this.state;
      if (!s) return 0;
      if (!s.playing) return s.freezeT || 0;
      return (this.clock.hostNow() - s.epoch) / 1000;
    }
    _build() {
      this.el.innerHTML = '';
      this.node = null;
      this.media = null;
      this.onMediaError?.('');
      const c = this.state.content;
      if (c.kind === 'piece' || c.kind === 'pattern') {
        const cv = document.createElement('canvas');
        cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
        this.el.appendChild(cv); this.node = cv;
      } else if (c.kind === 'image') {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0';
        const img = document.createElement('img');
        img.style.cssText = 'position:absolute;display:block';
        img.onload = () => this._layout();
        img.onerror = () => {
          if (this.media === img) this.onMediaError?.('Image could not load. Check the address or choose another image.');
        };
        if (c.dataUrl || c.url) img.src = c.dataUrl || c.url;
        wrap.appendChild(img); this.el.appendChild(wrap); this.node = wrap; this.media = img;
      } else if (c.kind === 'video') {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0';
        const v = document.createElement('video');
        v.style.cssText = 'position:absolute;display:block';
        v.muted = true; v.playsInline = true; v.loop = true; v.autoplay = true;
        v.addEventListener('error', () => {
          if (this.media === v) this.onMediaError?.('Video could not play. Check the URL and video format.');
        });
        if (c.url) v.src = c.url;
        v.addEventListener('loadedmetadata', () => this._layout());
        wrap.appendChild(v); this.el.appendChild(wrap); this.node = wrap; this.media = v;
        v.play().catch(() => {});
      } else if (c.kind === 'url') {
        const f = document.createElement('iframe');
        f.style.cssText = 'position:absolute;left:0;top:0;border:0;transform-origin:0 0;background:#000';
        f.src = c.url || 'about:blank';
        f.title = 'Wall web piece';
        f.tabIndex = -1;
        this.el.appendChild(f); this.node = f;
      }
      this.kind = c.kind;
    }
    _view() {
      // returns {s, ox, oy}: wall px -> stage px: px = (wall - o) * s
      const s = this.state, W = s.wall.w, H = s.wall.h;
      const sw = this.el.clientWidth || 1, sh = this.el.clientHeight || 1;
      if (this.cell < 0) {
        const sc = Math.min(sw / W, sh / H);
        return { s: sc, ox: -(sw / sc - W) / 2, oy: -(sh / sc - H) / 2 };
      }
      const r = tileRect(s, this.cell);
      const sc = Math.max(sw / r.w, sh / r.h) * (this.cal.scale || 1);
      // center the tile window on the screen, then apply calibration shift
      const ox = r.x + (this.cal.dx || 0) - (sw / sc - r.w) / 2;
      const oy = r.y + (this.cal.dy || 0) - (sh / sc - r.h) / 2;
      return { s: sc, ox, oy };
    }
    _layout() {
      if (!this.node || !this.state) return;
      const { s, ox, oy } = this._view();
      const W = this.state.wall.w, H = this.state.wall.h;
      if (this.kind === 'image' || this.kind === 'video' || this.kind === 'url') {
        this.node.style.width = W + 'px';
        this.node.style.height = H + 'px';
        this.node.style.transform = `translate(${-ox * s}px,${-oy * s}px) scale(${s})`;
        if (this.media) {
          const iw = this.media.videoWidth || this.media.naturalWidth || W;
          const ih = this.media.videoHeight || this.media.naturalHeight || H;
          const cs = Math.max(W / iw, H / ih);
          this.media.style.width = iw * cs + 'px';
          this.media.style.height = ih * cs + 'px';
          this.media.style.left = (W - iw * cs) / 2 + 'px';
          this.media.style.top = (H - ih * cs) / 2 + 'px';
        }
      }
    }
    _loop(now) {
      this._raf = requestAnimationFrame(this._loop);
      if (!this.state || !this.node) return;
      if (this.kind === 'piece' || this.kind === 'pattern') {
        const cv = this.node, dpr = Math.min(window.devicePixelRatio || 1, 2);
        const sw = this.el.clientWidth, sh = this.el.clientHeight;
        if (!sw || !sh) return;
        if (cv.width !== Math.round(sw * dpr) || cv.height !== Math.round(sh * dpr)) {
          cv.width = Math.round(sw * dpr); cv.height = Math.round(sh * dpr);
        }
        const ctx = cv.getContext('2d');
        const { s, ox, oy } = this._view();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, sw, sh);
        ctx.translate(-ox * s, -oy * s); ctx.scale(s, s);
        const W = this.state.wall.w, H = this.state.wall.h;
        if (this.kind === 'piece') {
          const p = PIECES[this.state.content.piece] || PIECES.tide;
          p.draw(ctx, W, H, this.contentTime());
        } else {
          drawPattern(ctx, W, H, this.state.grid);
        }
      } else if (this.kind === 'video' && this.media) {
        if (now - this._lastVidCheck > 400) {
          this._lastVidCheck = now;
          const v = this.media;
          if (v.duration && isFinite(v.duration)) {
            const target = ((this.contentTime() % v.duration) + v.duration) % v.duration;
            let diff = target - v.currentTime;
            if (diff > v.duration / 2) diff -= v.duration;
            if (diff < -v.duration / 2) diff += v.duration;
            if (!this.state.playing) {
              if (!v.paused) v.pause();
              if (Math.abs(diff) > .05) v.currentTime = target;
            }
            else {
              if (v.paused) v.play().catch(() => {});
              if (Math.abs(diff) > 0.35) v.currentTime = target;
              else v.playbackRate = clamp(1 + diff * 0.6, 0.9, 1.1);
            }
          }
        }
      }
    }
    destroy() { if (this._raf) cancelAnimationFrame(this._raf); this._raf = null; }
  }

  function defaultState() {
    return {
      v: 1,
      content: { kind: 'piece', piece: 'tide', url: '', dataUrl: '' },
      wall: { w: 1920, h: 1080 },
      grid: { cols: 2, rows: 2, auto: true },
      bezel: 24,
      epoch: Date.now(),
      playing: true,
      freezeT: 0,
      tiles: {},
    };
  }

  function roomCode() {
    const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)];
    return s;
  }

  window.Mural = { PIECES, drawPattern, tileRect, autoGrid, ClockSync, Transport, Stage, defaultState, roomCode, clamp };
})();
