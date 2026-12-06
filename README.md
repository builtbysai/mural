# Mural

**Turn a pile of phones and tablets into one big screen.**

Mural is a zero-backend clone-and-improve of
[Junkyard Jumbotron](https://jyjt.video) (MIT Media Lab, 2011; revived
by Harvey Moon). Lay screens side by side, scan one QR code on each,
and a single picture flows across all of them — generative art, an
image, a video, or any web piece, sliced live per screen.

Live: **https://builtbysai.com/mural/** · Demo wall:
**https://builtbysai.com/mural/demo.html**

## Try it in 30 seconds (one device)

1. Open the [demo wall](https://builtbysai.com/mural/demo.html) — a
   simulated 2×2 wall proving the slicing and sync.
2. Or click **“Open live test”** there: a host window and a tile window
   open in your browser and connect with no server at all.

## Run a real wall

**Host (laptop):**

1. Open https://builtbysai.com/mural/ — you get a room code and QR.
2. Pick content: a built-in generative piece, an image, a video URL,
   any web piece URL, or the test pattern.
3. Set the grid (auto by default) and bezel compensation. Drag tiles
   in the preview to calibrate.

**Each phone/tablet:**

1. Scan the QR (or open the join link and enter the code).
2. Tap **TAP TO JOIN** — the screen goes fullscreen and becomes one
   tile. Tap again anytime for nudge controls.

**Different networks?** Same-browser walls need nothing. For phones on
other networks, deploy the tiny relay in [`relay/`](relay/README.md)
(one Cloudflare Worker, free tier) and paste its `wss://` URL into the
host page — the QR then carries it automatically.

## How it works

- The picture lives in **wall coordinates** (default 1920×1080). Each
  tile renders the full picture through its own window: window offset
  = grid position × (tile size + bezel gap), plus per-tile calibration
  (dx/dy/scale). Windows plus bezel gaps tile the picture exactly, so
  the image continues *behind* the bezels.
- **Clock sync:** the host owns an epoch. Tiles estimate their clock
  offset from ping/pong round trips and host beacons (median-filtered),
  then compute content time locally. Generative pieces are pure
  functions of time, so every screen draws the identical frame —
  frame-locked, no streaming. Video tiles seek/rate-correct against
  the same epoch.
- **Transport:** JSON messages over BroadcastChannel (same browser)
  or the optional WebSocket relay. The relay also caches the last
  host state so reconnecting tiles resync instantly.
- **Reconnects:** tiles keep a persistent id; the host reassigns the
  same cell and calibration when a screen comes back.

## Improvements over JYJT

| | JYJT | Mural |
|---|---|---|
| Backend | Required (rooms, CV calibration, storage, signaling) | None by default; optional 90-line relay |
| Generative art | — | Built-in deterministic pieces, rendered locally per screen |
| Web pieces | — | Any URL sliced across the wall |
| Video sync | Stream latency | Shared-epoch clock sync + drift correction |
| Calibration | Photo + server OpenCV | Auto grid + bezel slider + per-tile drag/nudge (photo calibration on roadmap) |
| Fine-tuning | Retake the photo | Persistent per-tile dx/dy/scale, adjustable live |
| Bezel handling | Implicit in photo quads | Explicit slider, previewed |

Full study: [STUDY.md](STUDY.md).

## Files

- `index.html` — host page
- `join.html` — tile page (phones)
- `demo.html` — simulated wall in one page
- `piece.html` — the built-in generative pieces, full-screen
- `mural.js` — engine: slicing math, clock sync, transport, renderers
- `relay/` — optional Cloudflare Worker relay + deploy guide
- `STUDY.md` — inside-out study of JYJT

## Roadmap

- Photo calibration (in-browser marker detection → homographies for
  scattered piles, JYJT-style)
- WebRTC screen-share sender mode
- Per-tile rotation for portrait/landscape mixes
- Saved wall layouts

## Credit

Original concept: Junkyard Jumbotron by Rick Borovoy & Brian Knep,
MIT Media Lab (2011). Modern revival: Harvey Moon's
[jyjt.video](https://jyjt.video), whose client code this project
studied (see STUDY.md). Mural is an independent reimplementation with
a different architecture (static, local-rendering), built to learn
from and improve on the idea.
