// Mural relay — a tiny Cloudflare Worker + Durable Object that lets
// Mural tiles on different networks find their host. It only forwards
// small JSON messages (state, clock beacons, calibration). Content
// itself is rendered locally on every device, so the relay never
// carries video or images (except small host-uploaded images, which
// ride inside the state message).
//
// Deploy: see README.md in this folder. Free tier is plenty.

export class MuralRoom {
  constructor(state) {
    this.state = state;
    this.sockets = new Set();
    this.lastState = null;
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    this.sockets.add(server);

    // Late joiners get the current wall state immediately.
    if (this.lastState) {
      try { server.send(this.lastState); } catch {}
    }

    server.addEventListener("message", (event) => {
      const data = typeof event.data === "string" ? event.data : "";
      if (!data) return;
      // Remember the latest host state so reconnects resync instantly.
      if (data.includes('"type":"state"')) this.lastState = data;
      for (const sock of this.sockets) {
        if (sock !== server) {
          try { sock.send(data); } catch {}
        }
      }
    });

    const drop = () => this.sockets.delete(server);
    server.addEventListener("close", drop);
    server.addEventListener("error", drop);

    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/room\/([A-Za-z0-9_-]{1,32})$/);
    if (!match) {
      return new Response("Mural relay. Connect to /room/<CODE> over WebSocket.", {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    }
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket upgrade.", { status: 426 });
    }
    const id = env.MURAL_ROOM.idFromName(match[1].toUpperCase());
    return env.MURAL_ROOM.get(id).fetch(request);
  },
};
