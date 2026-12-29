# Buzzer Room

A game-show buzzer for up to eight players. Play at **[buzzer.imdevinc.com](https://buzzer.imdevinc.com/)**.

## Play

1. Enter a player name, choose a color, and select **Create room**. The color picker starts with a random color on your first visit.
2. Share the five-digit room code. Up to seven more players can join. Each player needs a different name.
3. Tap **Buzz in** or press Space. The first buzz the room receives wins. Network delay can affect the order.
4. Everyone sees the winner's name and color. The room resets after five seconds. There are no scores.

The browser remembers your player name and color. The lobby fills them in when you refresh or return later.

### Show the room on a TV

- **Chrome on Android:** On the live site, join or create a room, then select **Cast to TV**. The button appears when Chrome finds a Google Cast device. Keep the phone and TV on the same Wi-Fi network. The phone stays on the buzzer while the TV shows the room.
- **Desktop Chrome:** Open **TV display** in its own tab. Cast that tab from Chrome's **Cast, save, and share** menu.
- **TV browser:** Open the **TV display** link on the TV. Select **Full screen** if the browser supports it.

A TV display does not take a player slot. Select **Enable sound** on a browser display to hear the buzzer. Direct Google Cast from Chrome on iOS is not supported.

## Run locally

Use Node.js 22 or later. The site uses plain HTML, CSS, and JavaScript, with no frontend build step.

```sh
npx --yes wrangler@4.177.0 dev
```

Open `http://localhost:8787`. For other devices on your local network, add `--ip 0.0.0.0` and use the development computer's local IP address.

To check the game, open two tabs. Create a room, join with a different name and color, then open **TV display**. Check that each screen shows the same winner and returns to ready after five seconds. Refresh a player tab and check that the room, name, and color stay the same.

To check saved choices, change the name and color in the lobby and refresh before joining. Check that both fields keep their values in the same tab and in a new tab.

### Test Google Cast

Direct Google Cast uses the production hostname. Use a physical Android phone and Google Cast device to test device discovery, casting, gameplay, and stopping the cast. The browser display works in local development and in PR previews.

The Custom Receiver is registered with app ID `4ADD4DE0` and URL `https://buzzer.imdevinc.com/?cast-receiver=1`. The sender settings are in [`public/cast.js`](public/cast.js). Until you publish the receiver, use a Cast device registered for testing in the [Google Cast SDK Developer Console](https://cast.google.com/publish/).

## Deployment

### Code and PR previews

Cloudflare Workers Builds deploys this repo on pushes to `main`, including PR merges. Other branches get isolated Worker Previews. Cloudflare posts a preview link on open pull requests. No Terraform apply is needed for code or static asset changes.

To restore the connection, grant the **Cloudflare Workers and Pages** GitHub app access to `ImDevinC/buzzer-room`. Open **Workers & Pages → buzzer-room → Settings → Builds** in Cloudflare and connect the repo. Set the production branch to `main`, the root directory to `/`, and leave the build command blank. Enable Preview Builds and let Cloudflare generate the build token.

| Deployment | Command |
| --- | --- |
| Production | `npx --yes wrangler@4.177.0 deploy` |
| Preview | `npx --yes wrangler@4.177.0 preview` |

### Infrastructure

Terraform manages the Worker, its `workers.dev` URL settings, and the `buzzer.imdevinc.com` custom domain. Cloudflare creates the domain's DNS record and TLS certificate.

Use Terraform 1.11 or later and AWS credentials for the S3 state bucket `imdevinc-tf-storage` in `us-west-1`. The state key is `buzzer-room`, with S3 locking enabled. Export `CLOUDFLARE_API_TOKEN` with **Account → Workers Scripts → Edit** for the account and **Zone → Zone → Read** for `imdevinc.com`. If the token can see multiple accounts, set `TF_VAR_cloudflare_account_id` to select one.

```sh
terraform -chdir=terraform init
terraform -chdir=terraform plan
terraform -chdir=terraform apply
terraform -chdir=terraform output -raw site_url
```

Set up the account's `workers.dev` subdomain before a first infrastructure deployment. If you already have local state, use `terraform -chdir=terraform init -migrate-state` to move it to S3.

## Room data

Each room uses live WebSockets and one Durable Object. The class uses SQLite to run on Workers Free. The app makes no database writes. A room expires 15 seconds after its last connection closes. The browser uses session storage to reconnect after a refresh. Each Worker Preview has its own room namespace, so a preview room code does not join the same room in production.

## Keep the docs current

Review this README and [AGENTS.md](AGENTS.md) with every change. Update both in the same change when their instructions or descriptions no longer match the project.
