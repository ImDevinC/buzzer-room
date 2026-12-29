# Buzzer Room

A game-show buzzer for up to eight players. The first buzz the room receives wins. Everyone sees the winner's name and color, then the room resets after five seconds.

## Run locally

Use Node.js 22 or later.

```sh
npx --yes wrangler@4 dev
```

Open `http://localhost:8787`. To play from other devices on your local network, run `npx --yes wrangler@4 dev --ip 0.0.0.0` and use your computer's local IP address.

## Play

1. Enter a name, choose a color, and select **Create room**.
2. Share the five-digit code. Up to seven more players can select **Join a room** and enter that code. Each name must be unique in the room.
3. Tap **Buzz in** or press Space. The first buzz the room receives wins, so network delay can affect the order.
4. In Chrome on Android, select **Cast to TV** when a Google Cast device is available. Your phone stays on the buzzer. You can also open **TV display** on a TV browser, or cast that tab from desktop Chrome with **⋮ → Cast, save, and share → Cast**. Select **Enable sound** in a browser display to hear the buzzer there.

### Enable Google Cast

Register a **Custom Receiver** in the [Google Cast SDK Developer Console](https://cast.google.com/publish/) with the URL `https://buzzer.imdevinc.com/?cast-receiver=1`. Set `applicationId` in `public/cast.js` to the receiver's app ID and deploy. The Cast button stays hidden until an app ID is set and Chrome finds a device.

Register your Cast device for testing an unpublished receiver. Publish the receiver to make it available to other Cast devices. Keep the Android phone and TV on the same Wi-Fi network.

## Deploy to Cloudflare Workers Free

### Infrastructure

Set up your account's `workers.dev` subdomain in the Cloudflare dashboard first. Export `CLOUDFLARE_API_TOKEN` with **Account → Workers Scripts → Edit** for that account and **Zone → Zone → Read** for `imdevinc.com`.

Use Terraform 1.11 or later and AWS credentials with access to the `imdevinc-tf-storage` bucket. Terraform stores state at the `buzzer-room` key and uses S3 state locking.

```sh
terraform -chdir=terraform init
terraform -chdir=terraform plan
terraform -chdir=terraform apply
terraform -chdir=terraform output -raw site_url
```

Terraform finds the account from the token. If the token can see multiple accounts, set `TF_VAR_cloudflare_account_id` to select one.

Terraform manages the Worker, its custom domain, and its URL settings. Cloudflare creates the DNS record and TLS certificate for `buzzer.imdevinc.com`. Run Terraform when infrastructure changes.

If you already deployed with local state, run `terraform -chdir=terraform init -migrate-state` to copy it to S3.

### Code deploys and previews

In Cloudflare, open **Workers & Pages → buzzer-room → Settings → Builds** and connect `ImDevinC/buzzer-room`. Use `main` as the production branch and enable Preview Builds. Leave the build command blank and set these commands:

| Deployment | Command |
| --- | --- |
| Production | `npx --yes wrangler@4.177.0 deploy` |
| Preview | `npx --yes wrangler@4.177.0 preview` |

Workers Builds deploys code and static files on pushes to `main`, including PR merges. For other branches, it deploys an isolated Worker Preview and posts the URL on the pull request. Each preview has its own Durable Object namespace.

## Room data

Each room uses a Durable Object and live WebSockets. The Free plan requires a SQLite-backed Durable Object class, but the app makes no database writes. A room expires 15 seconds after its last connection closes. The browser keeps your room and player details in session storage so it can reconnect after a refresh.
