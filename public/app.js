import { setupCastSender, startCastReceiver } from "./cast.js";

const byId = (id) => document.getElementById(id);
const lobby = byId("lobby");
const game = byId("game");
const form = byId("room-form");
const codeInput = byId("code");
const nameInput = byId("name");
const colorInput = byId("color");
const enter = byId("enter");
const buzzer = byId("buzzer");
const result = byId("result");
const waiting = byId("waiting");
const displayLink = byId("display-link");
const connection = byId("connection");
const countdownBar = byId("countdown-bar");
const sessionKey = "buzzer-room";
const preferencesKey = "buzzer-room-preferences";
const url = new URL(location.href);
const displayCode = url.searchParams.get("display");
const castReceiver = url.searchParams.has("cast-receiver");
const receiverWaiting = byId("receiver-waiting");
const codePattern = /^\d{5}$/;

let session;
let socket;
let state;
let mode = "create";
let retry;
let attempts = 0;
let countdown;
let audio;
let soundEnabled = false;
let castSender;

function savedSession() {
  try {
    return JSON.parse(sessionStorage.getItem(sessionKey));
  } catch {
    return null;
  }
}

function saveSession(value) {
  if (castReceiver) return;
  try {
    if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // The live room also works when the browser blocks session storage.
  }
}

function savedPreferences() {
  try {
    return JSON.parse(localStorage.getItem(preferencesKey));
  } catch {
    return null;
  }
}

function savePreferences() {
  try {
    localStorage.setItem(preferencesKey, JSON.stringify({
      name: nameInput.value,
      color: colorInput.value,
    }));
  } catch {
    // Players can still use the form when the browser blocks local storage.
  }
}

function setMode(next) {
  mode = next;
  const joining = mode === "join";
  byId("create-mode").setAttribute("aria-pressed", !joining);
  byId("join-mode").setAttribute("aria-pressed", joining);
  byId("code-field").hidden = !joining;
  codeInput.disabled = !joining;
  codeInput.required = joining;
  enter.firstElementChild.textContent = joining ? "Join room" : "Create room";
  showError("");
}

function showError(text) {
  byId("form-error").textContent = text;
  byId("form-error").hidden = !text;
}

function setConnection(text) {
  connection.textContent = text;
  connection.hidden = !text;
}

function showLobby(error = "") {
  const last = session;
  clearTimeout(retry);
  clearInterval(countdown);
  const previous = socket;
  socket = null;
  previous?.close();
  session = null;
  state = null;
  attempts = 0;
  saveSession(null);
  setConnection("");
  document.body.classList.remove("display", "has-winner");
  game.hidden = true;
  if (castReceiver) {
    receiverWaiting.hidden = false;
    byId("receiver-status").textContent = error || "Choose Cast to TV from a player’s phone.";
    return;
  }

  castSender?.stop();
  if (displayCode !== null && location.search) history.replaceState(null, "", "/");
  if (last?.code) {
    setMode("join");
    codeInput.value = last.code;
  }
  lobby.hidden = false;
  form.inert = false;
  enter.disabled = false;
  showError(error);
}

function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")).join("");
}

function connect() {
  const endpoint = new URL("/api/room", location.href);
  endpoint.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  for (const key of ["mode", "code", "name", "color", "room"]) {
    if (session[key]) endpoint.searchParams.set(key, session[key]);
  }

  const current = new WebSocket(endpoint, ["buzzer", session.token]);
  socket = current;
  const timeout = setTimeout(() => current.close(), 8_000);
  current.addEventListener("message", ({ data }) => {
    if (socket !== current) return;
    clearTimeout(timeout);
    const message = JSON.parse(data);
    if (message.type === "error") {
      showLobby(message.error);
      return;
    }

    const firstView = game.hidden;
    session.code = message.code;
    session.room = message.id;
    if (session.mode === "create") session.mode = "join";
    saveSession(session);
    attempts = 0;
    setConnection("Live");
    if (firstView) openGame();
    render(message);
    if (firstView && session.mode !== "display") {
      buzzer.focus();
      void castSender?.showRoomOnTv();
    }
    if (message.sound && soundEnabled) playBuzz();
  });
  current.addEventListener("close", ({ code }) => {
    clearTimeout(timeout);
    if (socket !== current) return;
    if (code === 4001) {
      showLobby("This session is open in another tab.");
    } else if (session.room && attempts < 5) {
      setConnection("Reconnecting…");
      buzzer.setAttribute("aria-disabled", "true");
      retry = setTimeout(connect, 400 * 2 ** attempts++ + Math.random() * 200);
    } else {
      showLobby("Could not connect. Check your connection and try again.");
    }
  });
}

function openGame() {
  const display = session.mode === "display";
  document.body.classList.toggle("display", display);
  byId("room-code").textContent = session.code;
  byId("copy").hidden = display || !navigator.clipboard;
  byId("copy").textContent = "Copy code";
  displayLink.hidden = display;
  displayLink.href = `/?display=${session.code}`;
  byId("fullscreen").hidden = !display || !document.fullscreenEnabled;
  byId("cast-help").hidden = !display;
  byId("leave").textContent = display ? "Exit display" : "Leave";
  byId("announcement").textContent = "";
  lobby.hidden = true;
  receiverWaiting.hidden = true;
  game.hidden = false;
}

function render(next) {
  const winnerChanged = state?.winner?.until !== next.winner?.until;
  const display = session.mode === "display";
  state = next;
  const { players, winner } = state;
  byId("player-count").textContent = `${players.length} / 8 PLAYERS`;
  byId("players").replaceChildren(...players.map(({ name, color }) => {
    const item = document.createElement("li");
    item.dir = "auto";
    const dot = document.createElement("span");
    dot.className = "player-dot";
    dot.style.backgroundColor = color;
    item.append(dot, name);
    return item;
  }));

  document.body.classList.toggle("has-winner", Boolean(winner));
  buzzer.hidden = display;
  buzzer.setAttribute("aria-disabled", String(Boolean(winner)));
  result.hidden = !winner;
  waiting.hidden = !display || Boolean(winner);
  byId("buzzer-hint").textContent = "Tap or press Space";

  if (winner) {
    byId("winner").textContent = winner.name;
    document.body.style.setProperty("--winner", winner.color);
    document.body.style.setProperty("--winner-text", textColor(winner.color));
  }
  if (winnerChanged) {
    clearInterval(countdown);
    byId("announcement").textContent = winner ? `${winner.name} buzzed in first.` : "Ready to buzz.";
    if (winner) startCountdown(next.remaining);
  }
}

function textColor(hex) {
  const channels = hex.slice(1).match(/../g).map((value) => {
    const channel = parseInt(value, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.179 ? "#000" : "#fff";
}

function startCountdown(remaining) {
  const end = performance.now() + remaining;
  function tick() {
    const left = Math.max(0, end - performance.now());
    byId("countdown").textContent = Math.ceil(left / 1000);
    countdownBar.style.transform = `scaleX(${left / 5000})`;
    if (!left) clearInterval(countdown);
  }
  countdown = setInterval(tick, 50);
  tick();
}

async function enableSound() {
  try {
    audio ??= new AudioContext();
    await audio.resume();
    soundEnabled = true;
    byId("sound").textContent = "Mute sound";
  } catch {
    // Some browsers require another direct interaction to enable audio.
  }
}

function playBuzz() {
  if (!audio || audio.state !== "running") return;
  const start = audio.currentTime;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = "sawtooth";
  oscillator.frequency.setValueAtTime(185, start);
  oscillator.frequency.exponentialRampToValueAtTime(100, start + 0.32);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.linearRampToValueAtTime(0.15, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + 0.4);
}

function buzz() {
  if (buzzer.getAttribute("aria-disabled") === "true" || socket?.readyState !== WebSocket.OPEN) return;
  if (soundEnabled && audio.state !== "running") void audio.resume().catch(() => {});
  buzzer.setAttribute("aria-disabled", "true");
  byId("buzzer-hint").textContent = "Buzzing…";
  socket.send(JSON.stringify({ type: "buzz", round: state.round }));
}

byId("create-mode").addEventListener("click", () => setMode("create"));
byId("join-mode").addEventListener("click", () => setMode("join"));
nameInput.addEventListener("input", savePreferences);
colorInput.addEventListener("input", savePreferences);
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  if (!name) {
    showError("Enter a player name.");
    nameInput.focus();
    return;
  }
  savePreferences();
  void enableSound();
  showError("");
  form.inert = true;
  enter.disabled = true;
  session = { mode, code: mode === "join" ? codeInput.value : "", name, color: colorInput.value, token: newToken() };
  setConnection("Connecting…");
  connect();
});

buzzer.addEventListener("click", buzz);
document.addEventListener("keydown", (event) => {
  if (game.hidden || buzzer.hidden || event.code !== "Space" || event.repeat ||
      event.target.closest("button, a, input, summary")) return;
  event.preventDefault();
  buzz();
});
byId("sound").addEventListener("click", () => {
  if (soundEnabled) {
    soundEnabled = false;
    byId("sound").textContent = "Enable sound";
  } else {
    void enableSound();
  }
});
byId("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(session.code);
    byId("copy").textContent = "Copied";
  } catch {
    byId("copy").textContent = "Copy unavailable";
  }
});
byId("fullscreen").addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    setConnection("Full screen is unavailable");
  }
});
document.addEventListener("fullscreenchange", () => {
  byId("fullscreen").textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
});
byId("leave").addEventListener("click", () => {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  showLobby();
});
document.querySelector(".brand").addEventListener("click", (event) => {
  if (!session) return;
  event.preventDefault();
  showLobby();
});

const saved = castReceiver ? null : savedSession();
const preferences = castReceiver ? null : savedPreferences();
if (!castReceiver) {
  nameInput.value = typeof preferences?.name === "string" ? preferences.name : "";
  colorInput.value = /^#[\da-f]{6}$/i.test(preferences?.color)
    ? preferences.color
    : `#${Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, "0")}`;
}
if (castReceiver) {
  lobby.hidden = true;
  document.body.classList.add("cast-receiver");
  receiverWaiting.hidden = false;
  void startCastReceiver((code, room) => {
    if (session?.room === room) return;
    showLobby();
    session = { mode: "display", code, room, token: newToken() };
    byId("receiver-status").textContent = "Connecting to room…";
    setConnection("Connecting…");
    void enableSound();
    connect();
  }).catch(() => {
    byId("receiver-status").textContent = "Could not start Google Cast. Try connecting again.";
  });
} else if (codePattern.test(displayCode)) {
  session = saved?.mode === "display" && saved.code === displayCode
    ? saved
    : { mode: "display", code: displayCode, token: newToken() };
  lobby.hidden = true;
} else if (displayCode !== null) {
  showLobby();
  setMode("join");
  showError("Enter a 5-digit room code.");
} else if (saved?.mode === "join") {
  session = saved;
  nameInput.value = saved.name;
  colorInput.value = saved.color;
  if (!preferences) savePreferences();
  form.inert = true;
  enter.disabled = true;
}
if (!castReceiver && displayCode === null) {
  castSender = setupCastSender(byId("cast-to-tv"), byId("cast-notice"), () =>
    state && { code: state.code, room: state.id });
}
if (session) {
  setConnection("Connecting…");
  connect();
}
