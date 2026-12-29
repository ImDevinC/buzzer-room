import { DurableObject } from "cloudflare:workers";

const PLAYER_LIMIT = 8;
const DISPLAY_LIMIT = 8;
const ROUND_MS = 5_000;
const RECONNECT_MS = 15_000;
const CODE_PATTERN = /^\d{5}$/;
const TOKEN_PATTERN = /^[a-f0-9]{32}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/room") return new Response("Not found", { status: 404 });

    const [protocol, token] = (request.headers.get("Sec-WebSocket-Protocol") ?? "")
      .split(",").map((value) => value.trim());
    if (
      request.method !== "GET" ||
      request.headers.get("Upgrade")?.toLowerCase() !== "websocket" ||
      request.headers.get("Origin") !== url.origin ||
      protocol !== "buzzer" || !TOKEN_PATTERN.test(token)
    ) {
      return new Response("Invalid WebSocket request", { status: 400 });
    }

    const mode = url.searchParams.get("mode");
    if (mode === "create") {
      for (let attempt = 0; attempt < 10; attempt++) {
        const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 100_000)
          .padStart(5, "0");
        url.searchParams.set("code", code);
        const response = await env.ROOMS.getByName(code).fetch(new Request(url, request));
        if (response.status !== 409) return response;
      }
      return new Response("No room code available", { status: 503 });
    }

    const code = url.searchParams.get("code");
    if ((mode !== "join" && mode !== "display") || !CODE_PATTERN.test(code)) {
      return new Response("Invalid room request", { status: 400 });
    }
    return env.ROOMS.getByName(code).fetch(request);
  },
};

export class Room extends DurableObject {
  state = null;
  resetTimer;
  expireTimer;

  constructor(ctx, env) {
    super(ctx, env);
    // Attachments live only as long as the sockets, including during hibernation.
    this.state = this.connections()[0]?.data.state ?? null;
  }

  connections() {
    return this.ctx.getWebSockets()
      .map((socket) => ({ socket, data: socket.deserializeAttachment() }))
      .filter(({ socket, data }) => socket.readyState === WebSocket.OPEN && data);
  }

  fetch(request) {
    const { searchParams } = new URL(request.url);
    const mode = searchParams.get("mode");
    if (mode === "create" && this.state) return new Response(null, { status: 409 });

    const display = mode === "display";
    const expectedRoom = searchParams.get("room");
    const code = searchParams.get("code");
    const token = request.headers.get("Sec-WebSocket-Protocol").split(",")[1].trim();
    const name = (searchParams.get("name") ?? "").trim().normalize("NFC");
    const color = searchParams.get("color") ?? "";
    const nameKey = name.normalize("NFKC").toLowerCase();
    const connections = this.connections();
    const previous = connections.find(({ data }) => data.token === token && data.display === display);
    const others = connections.filter((connection) => connection !== previous);
    const players = others.filter(({ data }) => !data.display);

    let error;
    if (mode !== "create" && (!this.state || (expectedRoom && expectedRoom !== this.state.id))) {
      error = "Room not found. Check the code or start a new room.";
    } else if (display) {
      if (others.length - players.length >= DISPLAY_LIMIT) error = "This room has too many displays open.";
    } else if (!name || name.length > 24 || /[\p{Cc}\p{Bidi_Control}]/u.test(name) || !/^#[0-9a-f]{6}$/i.test(color)) {
      error = "Enter a name of 1 to 24 characters and choose a color.";
    } else if (players.some(({ data }) => data.nameKey === nameKey)) {
      error = "That name is already in use. Choose a different name.";
    } else if (players.length >= PLAYER_LIMIT) {
      error = "This room is full. Up to 8 players can join.";
    }

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const response = new Response(null, {
      status: 101,
      webSocket: client,
      headers: { "Sec-WebSocket-Protocol": "buzzer" },
    });

    if (error) {
      server.send(JSON.stringify({ type: "error", error }));
      server.close(1008, "Room request rejected");
      return response;
    }

    clearTimeout(this.expireTimer);
    this.state ??= { id: crypto.randomUUID(), code, round: 1, winner: null };
    this.resetIfDue();
    server.serializeAttachment({ token, display, name, nameKey, color, state: this.state });
    if (previous) {
      previous.socket.serializeAttachment(null);
      previous.socket.close(4001, "Session opened in another tab");
    }
    this.broadcast();
    return response;
  }

  webSocketMessage(socket, message) {
    const player = socket.deserializeAttachment();
    if (!player || player.display || typeof message !== "string" || message.length > 100) return;

    let input;
    try {
      input = JSON.parse(message);
    } catch {
      return;
    }

    this.resetIfDue();
    if (input?.type !== "buzz" || input.round !== this.state.round || this.state.winner) return;

    // There is no await between checking the round and claiming it.
    this.state.winner = { name: player.name, color: player.color, until: Date.now() + ROUND_MS };
    this.resetTimer = setTimeout(() => this.resetIfDue(), ROUND_MS);
    this.broadcast(true);
  }

  resetIfDue() {
    if (!this.state?.winner || Date.now() < this.state.winner.until) return;
    clearTimeout(this.resetTimer);
    this.state.winner = null;
    this.state.round++;
    this.broadcast();
  }

  webSocketClose(socket) {
    this.disconnect(socket);
    socket.close();
  }

  webSocketError(socket) {
    this.disconnect(socket);
    socket.close(1011, "Connection error");
  }

  disconnect(socket) {
    if (!socket.deserializeAttachment()) return;
    socket.serializeAttachment(null);
    if (this.connections().length) {
      this.broadcast();
      return;
    }
    this.expireTimer = setTimeout(() => {
      clearTimeout(this.resetTimer);
      this.state = null;
    }, RECONNECT_MS);
  }

  broadcast(sound = false) {
    const connections = this.connections();
    const { id, code, round, winner } = this.state;
    const players = connections.filter(({ data }) => !data.display)
      .map(({ data }) => ({ name: data.name, color: data.color }));
    const message = JSON.stringify({
      type: "state", id, code, round, winner, players, sound,
      remaining: winner ? Math.max(0, winner.until - Date.now()) : 0,
    });
    for (const { socket, data } of connections) {
      socket.serializeAttachment({ ...data, state: this.state });
      try {
        socket.send(message);
      } catch {
        // The client can disconnect while a state update is on its way.
      }
    }
  }
}
