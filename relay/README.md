# Mural relay

Mural works with **no server at all** when the host and tiles live in the
same browser (BroadcastChannel). To join phones on other networks — the
usual case — the wall needs one tiny message relay. This folder is that
relay: a Cloudflare Worker with a Durable Object per room. It forwards
small JSON messages only; all rendering happens on the devices.

## Deploy (about two minutes, free tier)

```sh
npm install -g wrangler   # or: npx wrangler …
cd relay
wrangler login            # opens your Cloudflare account
wrangler deploy
```

Wrangler prints a URL like `https://mural-relay.<you>.workers.dev`.
In Mural's host page, paste it as the relay URL with `wss://`:

```
wss://mural-relay.<you>.workers.dev
```

The join link and QR code then carry the relay automatically, so phones
just scan and join.

## What the relay does

- `GET /room/<CODE>` (WebSocket upgrade) joins that room.
- Every message is forwarded to the other members of the room.
- The latest host `state` message is cached and replayed to new
  connections, so a reconnecting phone resyncs instantly.
- Rooms are ephemeral: when the last socket leaves, the room is gone.

## Costs & limits

Cloudflare's free tier (100k requests/day, Durable Objects included on
the Workers Paid plan's free allowance for SQLite-backed DOs — check
current terms) is far beyond what a living-room wall needs: a handful of
small messages per second. If you outgrow it, any WebSocket echo room
that replays the last `state` message can replace this worker — the
protocol is plain JSON, documented in `../mural.js`.

## LAN alternative

On one home network you can also run any static file server plus this
worker locally (`wrangler dev --local`) and point the relay URL at your
machine's LAN address. Phones must reach it over `ws://` — browsers
allow plain `ws://` only from `http://` pages, so serve the Mural pages
over plain HTTP on the LAN too, or keep the Cloudflare relay (simpler).
