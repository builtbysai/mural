# Study: Junkyard Jumbotron (JYJT) — how it works, what Mural keeps, what it improves

Mural is a clone-and-improve of **Junkyard Jumbotron**, the multi-phone
video wall from the MIT Media Lab (Rick Borovoy & Brian Knep, 2011),
revived as [jyjt.video](https://jyjt.video) by Harvey Moon. This study
was written from JYJT's own client code (landing page, leader page,
display client, video sender, stylesheet, manifest — fetched and read
in full, Dec 2026), not from marketing copy.

## The original idea (2011)

Lay a pile of mismatched phones, tablets, and laptops on a table and
make them act as one display. The trick that made it magical: you
don't arrange the screens in a grid — you scatter them, take one photo
of the pile, and the software works out where every screen physically
is. The picture then flows across the pile, gaps and all, as if the
bezel edges were just holes in one big screen.

## How jyjt.video works today

### Shape of the system

JYJT is a **server-backed** app. A small backend owns rooms and does
all the geometry:

- `POST /api/rooms` mints a room: a 5-letter code plus a `leader_key`
  that lives only in the leader's browser (localStorage).
- WebSockets: `/ws/room/<CODE>/leader` for the host, `/ws/room/<CODE>/display`
  for each screen. The server is the single source of truth for room
  state (mode, canvas, per-display transforms) and pushes it to everyone.
- Server-generated assets: join QR (`/api/rooms/<CODE>/qr.png`),
  calibration markers (`/marker/<id>.png`, `/charuco/<id>.png`), test
  pattern (`pattern.svg`), calibration overlay preview (`overlay.jpg`),
  a downloadable 3D scene JSON, and uploaded images (kept ~30 days).

### Leader flow (three tabs)

1. **Displays** — shows the join QR/URL and a live table of joined
   displays: id, device model + diagonal (from UA client hints),
   resolution × DPR, online status, calibrated ✓/—. Steps 2–3 stay
   locked until at least one display is online.
2. **Calibrate** — the heart of JYJT. Each display shows a marker
   (a single ArUco-style tag, or optionally a full-screen ChArUco board
   that stays detectable when partly covered). The leader photographs
   the whole pile and uploads the photo; the server detects the
   markers (OpenCV), computes a **homography per display** — a 3×3
   matrix mapping the shared canvas onto that physical screen as seen
   in the photo — plus the canvas size and each screen's quad. The
   leader can then pick a canvas mode (normal / ortho / passthrough),
   correct photo rotation (0/90/180), toggle a "ghost" full-image
   overlay to see where content lands beyond the screens, and download
   the 3D scene.
3. **Content** — test pattern, uploaded image (personal library of
   anonymous uploads), or video.

### Display client

- Tap-to-join → fullscreen + wake lock (with an iPhone home-screen
  hint, since iPhone Safari has no Fullscreen API).
- Per-tab token (sessionStorage): a returning device **reclaims its
  slot and calibration** instead of duplicating.
- Renders by applying the server homography as a CSS `matrix3d` to a
  full-canvas content element — elegant: one transform, any screen
  angle, perspective included.
- Reconnects with exponential backoff; a resize invalidates the matrix
  and re-reports the new size for recalibration.
- Video watchdog: if a stream dies or stays frameless ~9 s, it asks
  the sender for a fresh WebRTC offer (full ICE redo).

### Video path

Video never touches the server as media. A separate **sender page**
(`/send/<CODE>`, opened on the machine that has the video) captures
screen / camera / a test canvas and streams **WebRTC peer-to-peer to
each display**; the server only relays signaling. STUN only
(`stun.l.google.com`), no TURN — so it works best when sender and
displays share a LAN, which matches the "pile on a table" use case.
Sync between screens is whatever stream latency gives you: close, not
frame-locked.

## What JYJT does well (Mural keeps these)

- **Photo calibration** — scatter screens, one photo, done. Still the
  best UX for arbitrary piles. (Mural v1 uses grid + manual calibration;
  photo calibration is on the roadmap, see below.)
- **Homography-as-CSS-transform** — one `matrix3d` handles position,
  scale, rotation, and perspective. Mural's grid slicing is the
  axis-aligned special case of the same idea.
- **Slot reclaim by token**, backoff reconnect, wake lock, fullscreen
  handling incl. iOS quirks, video watchdog — all proven details;
  Mural mirrors them.
- **Gated leader flow** (no calibrate/content before a display joins)
  and the ghost overlay preview.

## Where JYJT is limited (Mural's improvements)

1. **It needs its server for everything** — rooms, calibration CV,
   image storage, signaling, QR, pattern. If the server is down, the
   wall is down; self-hosting means running their backend.
   → **Mural: zero-backend by default.** Host and tiles in one browser
   talk over BroadcastChannel; for real phones, a ~90-line Cloudflare
   Worker relay (included in `relay/`) forwards JSON only. The whole
   app is static files on GitHub Pages.
2. **Video is streamed, so sync is approximate and bandwidth scales
   with screens.** → **Mural's generative mode renders locally:**
   every device draws the same deterministic piece from a shared
   epoch through its own window — frame-locked sync, zero streaming.
   Video mode still exists, but tiles clock-sync to the shared epoch
   with continuous drift correction instead of hoping streams align.
3. **Content is pattern / image / video only.** → Mural adds
   **web-piece mode**: any generative web page (e.g. a
   builtbysai.com/generative-doodles piece) sliced across the wall.
4. **Calibration requires a camera photo and server CV.** Great for
   scattered piles, heavy for a tidy 2×2 of phones. → Mural v1:
   **auto grid + bezel-compensation slider + per-tile drag/nudge
   calibration** — instant, no photo, works when screens sit in a
   rough grid (the common case). Photo calibration stays the roadmap
   item for scattered piles.
5. **No manual fine-tuning after calibration.** If the photo solve is
   a few pixels off, you retake the photo. → Mural: every tile has
   persistent dx/dy/scale you can drag on the host preview or nudge
   from the phone itself.
6. **Bezel handling is implicit** (it falls out of the photo quads).
   → Mural makes it explicit: one slider sets how many wall-pixels of
   picture hide behind each bezel gap, and the preview shows the gaps.

## Relay options evaluated for a static site

- **BroadcastChannel** — same browser/device only, but zero setup and
  perfect for testing and single-machine walls. Shipped as the default.
- **Cloudflare Worker + Durable Object** — free tier, ~90 lines,
  room = one DO, replays last state to late joiners. Shipped in
  `relay/`.
- **Public MQTT brokers over WebSocket** (EMQX/Mosquitto test
  brokers) — no signup, but hand-rolling an MQTT client is error-prone
  and public brokers are unreliable/abusable. Rejected.
- **PeerJS cloud signaling** — free, but adds a third-party dependency
  and a runtime dependency on their broker; also WebRTC data channels
  are more machinery than JSON state sync needs. Rejected for v1;
  possible later for direct device-to-device mode.

## Roadmap (beyond v1)

- Photo calibration (ArUco detection in-browser via WASM OpenCV or a
  small CV worker) → full homographies for scattered piles.
- WebRTC sender mode (screen-share from the host machine), borrowing
  JYJT's watchdog pattern.
- Per-tile rotation for portrait/landscape mixes.
- Saved wall layouts (named rooms with remembered calibration).
