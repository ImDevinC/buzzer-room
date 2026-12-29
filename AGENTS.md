# Buzzer Room

Buzzer Room is a game-show buzzer for up to eight players. It uses plain HTML, CSS, and JavaScript with a Cloudflare Worker and SQLite-backed Durable Objects. There is no frontend build step.

## Keep the docs current

Review this file and [README.md](README.md) with every change. Update both in the same change when behavior, architecture, development, deployment, or testing instructions change. Keep this file focused on implementation rules. Keep player and operator instructions in the README.

## Where to look

| Area | File |
| --- | --- |
| Room allocation, WebSocket protocol, players, and rounds | [`src/worker.js`](src/worker.js) |
| Lobby, player buzzer, TV display, and receiver markup | [`public/index.html`](public/index.html) |
| Browser session, WebSocket client, view updates, and sound | [`public/app.js`](public/app.js) |
| Google Cast sender, receiver, and app ID | [`public/cast.js`](public/cast.js) |
| NeoBrutalism-style layout, controls, and winner colors | [`public/style.css`](public/style.css) |
| Worker entry point, static assets, Durable Object bindings, and migrations | [`wrangler.json`](wrangler.json) |
| Worker and URL settings, custom domain, and state backend | [`terraform/`](terraform/) |

## Room and client rules

- Wrangler serves `public/` and routes `/api/*` to the Worker first. Keep `/api/room` and its client in sync if the protocol changes.
- `/api/room` requires a same-origin WebSocket upgrade. The client offers `buzzer` and a private, 32-character lowercase hexadecimal session token as subprotocols. The server selects only `buzzer`. Do not put the token in URLs or broadcast it.
- Treat the five-digit room code as a string, including leading zeros. The code selects a Durable Object. The room UUID distinguishes successive rooms that use the same code. Reconnects and the Cast receiver supply that UUID.
- The Worker enforces eight players and a separate limit of eight read-only displays. It checks name uniqueness with a normalized, lowercase key. A matching session token and role can replace its old socket without using another slot.
- The Durable Object decides the winner by arrival order. Keep the winner check and assignment synchronous. Reject buzzes for stale rounds. The server controls the five-second reset. Send the sound flag only when a buzz wins.
- Use live memory and WebSocket attachments for room state. Attachments restore state after hibernation. The room expires 15 seconds after its last connection closes, including any display. The app has no database writes or score history.
- Browser session storage lets a player reconnect after a refresh. Keep the room's name and color on reconnect. Store only the lobby name and color in local storage. Start with a random color if no color is saved. Render player names as text.
- The browser display (`/?display=12345`) and the Cast receiver (`/?cast-receiver=1`) share the read-only view. Native Cast sends only the room code and UUID to the TV, which opens its own WebSocket. Keep the phone in player mode.

## Deployment boundaries

- Production is [buzzer.imdevinc.com](https://buzzer.imdevinc.com/). Cloudflare Workers Builds deploys pushes to `main`. Other branches use Worker Previews. The GitHub app must have access to `ImDevinC/buzzer-room`.
- Wrangler deploys the runtime and assets. Keep `ROOMS` bound to `Room` in both production and `previews`. The binding is local to each deployment environment. Preserve the applied SQLite migration and add new migrations for future class changes.
- Terraform provisions the Worker, domains, and preview URL settings. It does not own code deployments or the dashboard's Workers Builds settings. Use the existing S3 bucket and `buzzer-room` state key with locking.
- The registered Google Cast app uses the production origin and `/?cast-receiver=1`. Native Cast stays disabled on localhost and Worker Previews by design. Keep the regular TV display available on those origins.

## Validation

Run these checks from the project root as applicable. Use Node.js 22 or later.

```sh
node --check src/worker.js
node --check public/app.js
node --check public/cast.js
terraform -chdir=terraform fmt -check
terraform -chdir=terraform validate
git diff --check
```

On a fresh checkout, use `terraform -chdir=terraform init -backend=false` to install providers for validation without connecting to S3. Use a normal Terraform plan for infrastructure changes.

There is no checked-in test suite. Use Wrangler dev and browser tabs to check create, join, reconnect, read-only display, winner color, and reset. For preview changes, check that a preview room cannot be joined from production. Test native Cast with a real Android phone and Cast device before claiming it works on hardware.
