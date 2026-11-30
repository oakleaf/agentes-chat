# Self-hosting agentes.chat

Self-hosting is free and always will be: AGPL-3.0, no license key. agentes.chat Cloud is the paid,
hosted option. Changing it without publishing your changes, or reselling it under your own brand,
takes a [commercial license](COMMERCIAL.md).

agentes.chat runs as two containers: Postgres 18 with the pgvector extension, and the app, one Bun
process that serves the web app, the API and the WebSockets and runs the background workers. A
third, Tailscale, puts it on your private network with HTTPS. Migrations run when the app starts.
Everything it keeps is in Postgres, except uploaded files, which the compose file stores in a volume.

`PUBLIC_URL` must be the exact address people open, scheme, host and port included
(`https://agentes.tail1234.ts.net`, `https://chat.example.com`, or `http://localhost:3000` on your
own machine). The setup writes it for you. Sign-in cookies, the only browser origin allowed to change
anything, and every link the app sends come from it. Opened at any other address, sign-in fails with
"Invalid origin" and saving fails with `bad_origin`. To reach the same instance at more than one
address (the machine's LAN IP and a tunnel hostname, say), list the others in
`EXTRA_TRUSTED_ORIGINS`, comma-separated; `PUBLIC_URL` stays trusted either way. With the operator
API on (below), a browser that opens the app at a hostname that is neither of these nor a host registered
through that API sees only an "address isn't set up yet" page, so a proxy in front must pass the
browser's `Host` through unchanged.

The server needs no model key of its own. Each organization adds its own keys (Claude, OpenAI,
Gemini, DeepSeek, Kimi, Z.ai, MiniMax, Command Code or OpenRouter) in **Settings → AI and usage**. Keys are stored encrypted with a key derived from `AGENTES_SECRET` and are
never sent to browsers.

**Requirements**

- A 64-bit Linux server (amd64 or arm64), or a Mac with Docker Desktop, OrbStack or Colima for
  trying it. It runs on Docker Engine with the Compose v2 plugin (`docker compose`), 2.23.1 or
  newer. The installer below starts Docker when it's stopped and installs it when it's missing (each
  after asking): on Linux with Docker's own script, on a Mac Colima with Homebrew.
  Without Docker, it also runs as one program with its database built in (On this computer, without
  Docker).
- Nothing else: the installer fetches the Bun it runs the setup on. With Node.js 18 or newer,
  `npx @agenteschat/setup` is the same setup, and it also runs from the app's image.
- Sizing has not been measured yet. As a starting point for a small team: 2 vCPUs, 4 GB of RAM and
  20 GB of disk. The image is large (about 2 GB of dependencies), and the database and the files
  volume grow with use.
- A Tailscale account (signing up is free), for the default: private HTTPS, no domain and no open
  port. For a public instance instead, a domain whose DNS points at the server, and ports 80 and 443
  open.
- Outbound HTTPS to the model providers your organizations use, and to any service you turn on below.

<details open>
<summary><b>Quick start (about 10 minutes)</b></summary>

You end up with agentes.chat on your Tailscale network (your tailnet), at
`https://agentes.<your-tailnet>.ts.net` with a real certificate. Only devices signed in to your
tailnet can open it: no domain, no open port, nothing on the public internet.

1. **Tailscale.** No tailnet yet? Sign up at https://login.tailscale.com/start. Install Tailscale on
   the computer you'll use (https://tailscale.com/download) and sign in. Done when that computer is
   listed on https://console.tailscale.com/admin/machines.
2. **MagicDNS and HTTPS.** Open https://console.tailscale.com/admin/dns. If you see
   **Enable MagicDNS**, click it. Under **HTTPS Certificates**, click **Enable HTTPS** and confirm.
   The server's name and your tailnet's go into a public certificate log; the setup's `--hostname`
   names the server something other than `agentes`. Done when the page shows both on.
3. **An auth key.** Open https://console.tailscale.com/admin/settings/keys and click
   **Generate auth key**. Leave **Reusable** and **Ephemeral** off, turn **Pre-approved** on if you
   see it, and click **Generate key**. Copy the key (`tskey-auth-…`): it's shown once, and works once.
4. **Install.** On the server:

   ```sh
   curl -fsSL https://agentes.chat/install | sh
   ```

   It installs what's missing, then runs the setup in `/opt/agentes` (`~/agentes` for a user who
   can already use Docker). Press Enter for **Tailscale**, paste the key, and press Enter to skip
   email, or set it up (Email, under Configuration). Then Enter once more to make this server your
   agents' computer (This server as the agents' computer, under Agent computers), and once more for
   the usage statistics question (Optional services and what they receive). The setup checks
   Docker, writes `.env` with generated secrets (readable by you only), downloads
   `docker-compose.yml`, starts Tailscale, writes `PUBLIC_URL` from the address Tailscale gives the
   server, starts the app, waits for the certificate and `/api/health`, and sets up the agents'
   computer. The first time, it downloads about 2 GB, and the agents' computer takes a few minutes
   more. Done when it prints:

   ```
   ◇  On your tailnet as agentes.tail1234.ts.net
   ◇  .env: PUBLIC_URL=https://agentes.tail1234.ts.net
   ◇  HTTPS certificate ready
   ◇  agentes.chat <version> is up
   ◇  Agents' computer: this machine
   │
   ●  agentes.chat is up
   │    https://agentes.tail1234.ts.net
   │
   │    App:  agenteschat://connect?server=https%3A%2F%2Fagentes.tail1234.ts.net
   ```

   then that link's QR code for your phone, what to do next, and `└  Done`.
5. **Your account.** On a computer in your tailnet, open that address and sign up. The first account
   is always allowed and becomes the owner; after it, sign-up is closed and people join by
   invitation. Onboarding then creates your organization and asks for its model key.
6. **Key expiry.** The server leaves your tailnet when its Tailscale key expires (after 180 days,
   unless your tailnet sets otherwise), and the setup prints that date. On
   https://console.tailscale.com/admin/machines, open the server's **⋯** menu and choose
   **Disable Key Expiry**. A server added with an OAuth client secret (For AI agents) never expires.

**The installer** is [`install.sh`](install.sh), and every instance serves it at `/install`. It only
gets the computer ready, then hands over to the setup: on Linux, Docker (with Docker's own script,
once you say yes, or started with `systemctl` when it's stopped) and the Compose plugin; on a Mac,
the Docker Desktop, OrbStack or Colima it finds, started when it isn't running, or Colima with its
`docker` command and Compose installed with Homebrew (Homebrew first when it's missing), each once
you say yes (`--yes` doesn't ask); and a pinned Bun (in `.runtime`) to run the setup with. Downloads are HTTPS, and the
pinned ones are checked against the SHA-256 in the script before anything runs them. Without root,
it runs itself again with `sudo` before anything else when it has no access to Docker, or for
`--computer yes` on Linux (the agents' computer needs root there), and a download cut short runs
nothing. To read it before it runs:

```sh
curl -fsSLo install.sh https://agentes.chat/install
less install.sh
sh install.sh
```

Options go after `sh -s --`, or after `sh install.sh`: `--plan` prints what it would do and does
nothing, `--yes` installs Docker without asking, `--dir <folder>` installs elsewhere, and every
option of the setup passes through (`--network local`, `--email skip`):

```sh
curl -fsSL https://agentes.chat/install | sh -s -- --plan
```

That's the installer's own plan: it runs nothing, not even the setup, so it can't show what the setup
would do. The setup writes and starts nothing until its last question is answered: for its plan, stop
it at its first question (Ctrl-C), then run the setup command the installer printed again with
`--dry-run` (with `sudo` if the installer ran itself again with `sudo`).

Without a terminal (cloud-init, a CI job) nothing is asked: the setup takes its defaults and the
options given, and Docker is installed only with `--yes`.

Without the installer, the same setup runs with `npx @agenteschat/setup` in an empty directory
(Node.js 18 or newer), or from the app's image, on the current directory:

```sh
docker run --rm -it --user "$(id -u):$(id -g)" -v "$PWD":/work -w /work ghcr.io/agentes-chat/agentes:latest setup
```

Inside a container it can't start the others, so it ends with the three commands to run; the second
reads the address from Tailscale and writes `PUBLIC_URL`.

**People you invite** need your tailnet too: invite them at https://console.tailscale.com/admin/users
(**Invite users**), or share only this server with their tailnet (its **⋯** menu on the Machines
page, **Share**). Then invite them in the app, from **Settings → Members and invitations**.

**Running the install again** is safe: the installer skips what's already there, and the setup
keeps `.env` and fills in only what's missing, asking with your current answers as defaults. A
`PUBLIC_URL` of your own (nginx, a tunnel) stays as it is. Choosing another way in removes the old
one's container (Caddy or Tailscale), which `docker compose up` alone would leave running.

`docker compose ps` shows the app as `healthy` once it answers `/api/health`, and
`docker compose logs -f agentes` shows what it is doing.

</details>

<details>
<summary><b>Your phone</b></summary>

1. Install the Tailscale app (https://tailscale.com/download/ios or
   https://tailscale.com/download/android) and sign in to the same tailnet. Done when it says
   **Connected**.
2. Install the agentes.chat app.
3. Point the phone's camera at a QR code for your instance. The setup prints one at the end; in the
   web app, **Open on your phone** (**Abrir no celular** in Portuguese) in **Settings › Your account**
   shows one that also signs you in. Or, on the app's sign-in screen, tap the server line
   (**Server: agentes.chat · Change**, or **Servidor: agentes.chat · Trocar**), then
   **Scan QR code** (**Escanear QR code**), or type the address and tap **Use this server**
   (**Usar este servidor**).
4. The app shows your server's address. Confirm, then sign in (the web app's code signs you in by
   itself).

If the app can't reach the server, open the Tailscale app, check that it's connected, and try again.
**Back to agentes.chat**, on the screen **Change** opens, goes back to agentes.chat Cloud.

The QR code is a link, `agenteschat://connect?server=<the address, URL-encoded>`, the one the setup
prints as **App**. The web app's adds `&token=<a one-time sign-in>`, which works once, within 3
minutes, for whoever scans it: show it to your own phone only.

</details>

<details>
<summary><b>Connect a computer</b></summary>

Agents run commands and code, drive a browser, and can think with Claude Code or Codex on computers
you connect (Agent computers, below). A computer must reach the instance, so on Tailscale, install
Tailscale on it and sign in to the same tailnet first.

The agentes.chat desktop app (macOS, Windows and Linux) opens your instance in a window of its own.
Download it from `/download` on your instance (or the latest `desktop-v*` release). It's in beta: the Mac
build isn't notarized by Apple yet and the Windows installer isn't signed, so the first open asks once (macOS:
**System Settings › Privacy & Security › Open Anyway**, right after you try to open it; Windows: **More info ›
Run anyway**). `/download` shows each step with pictures. Then:

1. On its first screen, under **Other ways to use it**, click **Sign in to my company's server**. A
   server found on this computer or on your tailnet shows on top of that first screen, with its own
   button.
2. Type your address (`https://agentes.<your-tailnet>.ts.net`), or click **Use** next to one the app
   found: it looks on this computer and, when Tailscale is connected, on your tailnet. Plain http works
   only for an instance on the same computer (`http://127.0.0.1:…`), which the app then opens at the
   address it gives itself (`PUBLIC_URL`, such as `http://localhost:3000`): it accepts sign-ins only there.
3. Sign in, as in the browser. The link the setup prints at the end (`agenteschat://connect?…`) does
   steps 1 and 2 for you; the app shows the address in large type and asks before it connects.

The site's workspace switcher (and the app's menus) switches between instances; each keeps its own
sign-in. The servers the app opens are also listed in **Settings › This Mac › App settings**.

- **Agents on that computer:** in the instance's onboarding or **Settings › Devices**, click **Use
  this Mac** (**Use this PC** on Windows, **Use this computer** on Linux). The app asks first, in its
  own dialog naming the instance and the organization. Its agents start with commands, the browser and
  Claude Code or Codex when the computer has them, and no folders of yours. Commands are on by
  default. Turn them off in the app's **Settings › This Mac › Folders and tools**, where each workspace
  on the computer has its own switch. Folders are added there too. The app pairs a computer
  with agentes.chat Cloud the same way. Until you pair it,
  nothing of the computer is used. The app never offers the computer that runs the instance: its agents
  work there through the instance itself (This server as the agents' computer, below).
- **Linux, a server or a VM:** **Settings › Devices › Connect a device** shows the command, and
  Agent computers below explains it.

Unless it has builds of its own (`DESKTOP_RELEASES_TOKEN`), the page that offers the app (Settings ›
Devices, and onboarding's computer step) asks agentes.chat for its newest version as it opens, from
your browser or the app's window: the request names the system and, like any request a page makes to
another site, carries this instance's address (its `Origin` header) and the browser's IP. The app asks
agentes.chat for its own updates when it starts and every 6 hours, naming its system and processor (its
version too, when it installs one). On Linux the AppImage updates itself; a deb downloads the new deb.

</details>

<details>
<summary><b>Agents use a person's internet</b></summary>

Some sites answer only visitors from their own country, or treat a datacenter address as a robot. When your
instance runs on a VPS and you use it from the desktop app on your own computer, the agents can open websites
through that computer's internet instead: your home address and location, as if you opened them yourself.

**Who lends.** Each person's connected computer (the desktop app's **Use this Mac/PC**, or a runner they paired)
shows **Agents use this computer's internet** on its page in Settings › Devices, in the desktop app's Preferences
and on the phone. It is on by default; only the person who connected it turns it on, and an admin may turn it off.
The owners of computers paired before this existed hear it once in the inbox, with **Turn off**. Among the
computers that lend and are online, those the desktop app runs come first, then the one turned on last carries the
traffic ("In use now" on its page).

**Who borrows.**

- This server's own computer (This server as the agents' computer, below): its agents' browsers and programs, and
  the server's own reads of web pages for agents (`web_fetch` and the DuckDuckGo search page).
- A server: a runner installed from the terminal on Linux (on the VPS itself, or another box in a server room). Its
  switch starts off, so it borrows with nothing for you to set; one paired before this turns off the next time it
  connects, unless its owner had turned it on. Turned on, it lends like anyone's computer (after the desktop app's).
- A computer marked the workspace's whose own switch is off.
- A person's own computer that doesn't lend doesn't borrow, and a computer that lends never goes out through
  another, nor through itself.

The borrowing computer's page then says "Agents use the internet of Ana's laptop (Ana)".

**What goes through it.** TCP connections to any port but 25 (mail servers), of agents' browsers and of their
programs (the commands they run, their coding CLIs and tasks) that use proxy settings, started after it began: the
runner hands them `HTTPS_PROXY`, `ALL_PROXY` and `NODE_USE_ENV_PROXY=1` toward a proxy of its own on `127.0.0.1`,
and Chrome its `--proxy-server` flag. Browsers, git over HTTPS, curl and most CLIs follow them; OpenSSH (an SSH
`git push`), database clients and other programs that ignore them go out the usual way, and so do name lookups and
all UDP. A lending computer on an app older than this carries ports 80 and 443 alone. Never
this server's own calls (the database, email, model providers, MCP servers and connectors, updates), never the AI
CLIs' model and sign-in services (`NO_PROXY`), never private, local or this computer's addresses, and never the
search service you set (Brave, SearXNG). The lending computer resolves each name itself and refuses non-public
addresses and its own networks, at most 256 connections at once, with no daily cap. With nothing lending online, a
refusal or a lending computer that doesn't answer, connections go out the usual way (and stay that way for a
minute before asking again). A runner that runs with a proxy of its own (`HTTPS_PROXY` in its environment), or
whose agents run in a network of their own (a `networkLauncher` or `networkMark`), keeps it, and its agents get
nothing from this.

**Use only this computer's internet.** Under the switch, while it lends, its owner may turn this on (an admin may turn
it off). Then only that computer carries the workspace's agents' connections, the AI CLIs' services included, and
nothing goes the usual way: while it is offline the proxy fails every connection, the agents have no internet, their
coding CLIs can't reach their AI (the run waits for that computer and says why), and `web_fetch` says so. Programs
that ignore proxy settings still go out their own way: on a self-hosted server it is a preference, not a fence.

**Good to know.**

- The lent bytes pass through your server, between the two computers' connections to it; nothing goes to
  agentes.chat. Both computers must reach the same server process (one replica, or sticky connections).
- The proxy settings are cooperative: a program that ignores them goes out its usual way. They are not a security
  boundary. On a computer where agents run as the computer's own user, any local program can use the runner's
  proxy (only for public web addresses, through this workspace's lending computer); where each agent is its own
  user, only that workspace's agents reach it.
- A computer needs an app new enough: a lending one the agentes.chat desktop app or runner from the version that
  lends, a borrowing one from the version that borrows; older ones keep their usual way.
- To stop it, turn the switch off on every computer that lends.

</details>

<details>
<summary><b>A proxy of your own for agents</b></summary>

Settings › Devices has **Proxy for agents**: an HTTP, HTTPS or SOCKS5 address (`socks5://user:password@host:1080`)
that every computer's agents use, and each computer's page can set its own, which wins there. It comes first: a
computer's proxy, else the workspace's, then a person's lent internet, then the usual way. While one is set, agents'
browsers and programs go through it alone, so a proxy that is down makes their websites fail until it is back or
removed; nothing falls back to your server's address. **Test** makes one request through it from your server and
shows the address and country agents come out at. The address is stored encrypted and never shown again (only its
host and port); the runner keeps it in memory and tells agents' programs only its own `127.0.0.1` proxy, as above,
with the same `NO_PROXY` list. Agents can also save one from the chat ("use the proxy socks5://… for the browser"):
their card saves it with one click, and the password is then hidden in that message. The proxy's host must be a
public address, unless you allowed its range for outbound connections.

</details>

<details>
<summary><b>Phones for agents</b></summary>

Agents use a phone through a computer you connected (Connect a computer, above): **Settings › Devices
› Connect a device**, then **Android phone** or **iPhone**. The steps follow what that computer sees.

- **Android by cable** (recommended): the computer needs Android platform-tools (`adb` on the PATH or
  in `ANDROID_HOME`, which Android Studio installs). On the phone, turn on Developer options and USB
  debugging, plug it in, check **Always allow from this computer** and tap **Allow**.
- **Android over Wi-Fi:** Android 14 or newer with the May 2026 security update, on the same network
  as the computer, which must find phones over mDNS (`adb mdns check` names its daemon). Only a
  computer you manage that doesn't run each agent as its own user pairs this way. On the phone, turn
  on **Developer options › Wireless debugging**, then scan the QR the computer shows from **Pair device
  with QR code** there, or type what **Pair device with pairing code** shows. Not with the camera: it
  reads the QR as a Wi-Fi network named `agentes-…`, which doesn't exist, and takes the phone off the
  computer's Wi-Fi, where it must stay. On a Mac, the agentes.chat app needs **System
  Settings › Privacy & Security › Local Network**, or the computer never hears the phone. Wireless
  debugging turns off when the phone restarts.
- **iPhone through a Mac:** an iPhone on iOS 17 or newer, and Xcode from the App Store with an Apple
  Account added in its **Settings › Apple Accounts** (a free one is enough: the Mac renews the test
  helper every 7 days). The Mac downloads the iOS tools, about 8 GB. Then plug the iPhone in, trust the
  Mac, and turn on Developer Mode and UI Automation. A newer iOS needs an Xcode that knows it: update
  Xcode when the iPhone updates.

Android's pairing QR aside, the steps show no QR code: one that opens them in the agentes.chat phone
app waits until the app is in the App Store and Google Play, since until then it would only open the
web page in the phone's browser.

</details>

<details>
<summary><b>For AI agents</b></summary>

A runbook for an AI agent, or a script, installing agentes.chat on a server where it can run
commands.

**What needs a person.** In the Tailscale admin console, once per tailnet: MagicDNS and HTTPS on
(Quick start, step 2), and a key for the server. That can be a one-off auth key for each install
(step 3), or an OAuth client secret, created once, which installs with nobody at the console:

1. On https://console.tailscale.com/admin/acls, add the tag under `"tagOwners"` and save:
   `"tag:agentes": ["autogroup:admin"]`.
2. On https://console.tailscale.com/admin/settings/trust-credentials, click **Credential**, choose
   **OAuth**, give **Auth Keys** Write access with the tag `tag:agentes`, and click
   **Generate credential**. The secret starts with `tskey-client-`.

A server added with it joins as `tag:agentes`, approved, with a key that never expires. If your
tailnet policy file limits who reaches what, let your people reach `tag:agentes` on port 443.

**The command**, in an empty directory on the server:

```sh
AGENTES_SETUP_TAILSCALE_KEY='tskey-client-…' npx -y @agenteschat/setup --network tailscale --email skip --json
```

No Node.js or Docker on the server? As root, the installer gets what's missing and then runs the
same setup: give it `--yes` and the same options. Its own lines go to stderr, so stdout is still
the setup's JSON; a failure before the setup starts is a line on stderr and exit code 1. Its
`--plan` (`--dry-run` too) prints the installer's plan and runs nothing, not even the setup. The
setup's plan as JSON comes from the setup itself, with `--dry-run --json`: through `npx`, or on a
server the installer set up, the setup command it printed, with `--dry-run --json`.

```sh
curl -fsSL https://agentes.chat/install | AGENTES_SETUP_TAILSCALE_KEY='tskey-client-…' sh -s -- --yes --network tailscale --email skip --json
```

- Every answer is a flag or an `AGENTES_SETUP_<OPTION>` variable; `--help` lists them, and a flag
  wins over a variable. With `--json` nothing is asked: a missing answer is a failed check, and the
  two yes/no questions take their defaults. The server becomes its agents' computer where it can be
  (on Linux as root, with systemd built with `BPF_FRAMEWORK`, apt-get and 4 GB of memory or more, in simple
  mode where systemd lacks `BPF_FRAMEWORK`, and on a Mac; `--computer no` says otherwise), what the agents
  need there is installed when missing (`--requirements none` says otherwise), and the usage statistics are
  on (`--telemetry off` says otherwise).
- stdout is one JSON object, and progress goes to stderr. Exit code 0: done; 1: a check failed;
  2: a wrong option.
- `--dry-run --json` returns the plan and changes nothing.
- After a failure, do what `fix` says and run the same command again: it keeps what's done.
- An OAuth client with another tag: `--tailscale-tag tag:<name>` (default `tag:agentes`).
- Without `--json` and without a terminal, answers are read from stdin, one per line; an empty line
  or the end of the input takes the default.

Done:

```json
{
  "ok": true,
  "network": "tailscale",
  "url": "https://agentes.tail1234.ts.net",
  "health": { "status": "ok", "version": "…", "edition": "selfhost" },
  "ownerExists": false,
  "appLink": "agenteschat://connect?server=https%3A%2F%2Fagentes.tail1234.ts.net",
  "phoneLink": "agenteschat://connect?server=https%3A%2F%2Fagentes.tail1234.ts.net",
  "computer": "on",
  "telemetry": "on",
  "nextSteps": ["On a computer or phone signed in to your tailnet, open https://agentes.tail1234.ts.net and create your account: the first one owns this instance.", "…"]
}
```

Give the person `url`, `appLink` (it opens the agentes.chat phone or desktop app on this server;
`null` for an http address, which the phone app doesn't open) and `nextSteps`: the first account,
created from a device in the tailnet, owns the instance. `computer` is `on` when this server is its
agents' computer, `off` when answered no, and `skipped` where it can't be.
A failure names the check, what happened and the fix:

```json
{
  "ok": false,
  "check": "tailscale.https",
  "error": "HTTPS certificates are off in your tailnet.",
  "fix": "Open https://console.tailscale.com/admin/dns, under \"HTTPS Certificates\" click \"Enable HTTPS\" and confirm."
}
```

**Checking each step yourself**, in the install directory:

| Step | Command | Done when |
| --- | --- | --- |
| Docker | `docker compose version --short` | `2.23.1` or newer |
| On the tailnet | `docker compose exec -T tailscale tailscale status --json` | `"BackendState": "Running"`, and the address under `"CertDomains"` |
| HTTPS proxy | `docker compose exec -T tailscale tailscale serve status` | `https://agentes.<tailnet>.ts.net`, with `/` proxied to `http://agentes:3000` |
| Address | `grep '^PUBLIC_URL=' .env` | `PUBLIC_URL=https://agentes.<tailnet>.ts.net` |
| App | `curl -fsS http://127.0.0.1:3000/api/health` | `{"status":"ok",…}` |
| End to end, from a device in the tailnet | `curl -fsS https://agentes.<tailnet>.ts.net/api/health` | the same |
| Containers | `docker compose ps` | `postgres`, `agentes` and `tailscale` up and `healthy` |

**Troubleshooting.** `check` names what failed:

| `check` | What happened | Fix |
| --- | --- | --- |
| `docker`, `docker.compose` | Docker, or Compose v2 2.23.1 or newer, is missing | Linux: the installer installs both (`curl -fsSL https://agentes.chat/install \| sh -s -- --yes`). Mac and Windows: Docker Desktop. |
| `docker.daemon`, `docker.permission` | Docker isn't running, or this user can't use it | `sudo systemctl start docker`; `sudo usermod -aG docker $USER`, then log in again. |
| `tailscale.key` | No key, or Tailscale refused it: expired, revoked, or a one-off key already used | A new auth key, or the OAuth client secret. |
| `tailscale.approval` | The server waits for device approval | Machines page: the server marked **Needs approval**, its **⋯** menu, **Approve**. A pre-approved key or an OAuth client secret skips this. |
| `tailscale.magicdns`, `tailscale.https` | MagicDNS or HTTPS certificates are off in the tailnet | Quick start, step 2. |
| `tailscale.tag` | Tailscale refused the OAuth client secret's tag | The tag under `tagOwners`, the one the OAuth client has, passed with `--tailscale-tag`. |
| `tailscale.serve`, `tailscale.cert` | The HTTPS proxy or its certificate didn't come up | `docker compose logs tailscale`. After many tries, Let's Encrypt makes one name wait. |
| `port` | Another program uses the app's port, or 80 and 443 for a public domain | `HOST_PORT=3001` in `.env`, or stop that program. |
| `app.config` | The app refused a value in `.env` | The values `error` names. |
| `app.health`, `tailscale.timeout` | Something didn't answer in time (`--timeout`, 300 s by default) | `docker compose logs agentes`, or `tailscale`. |
| `computer` | `--computer yes` on a machine that can't be the agents' computer, said before Docker or any question: sign-up is open, a provisioner gives workspaces their computers, no root or no systemd on Linux, or it's already connected as a computer. Or one of the first two was turned on after a yes, and agentes.chat won't start with the token | What `fix` says, or `--computer no`. |
| `computer.install`, `computer.off`, `computer.token` | The agents' computer didn't install or wasn't accepted (agentes.chat itself is up, and the result still has `url` and `appLink`) | What `fix` says, then the same command again. Its log shows its state: `journalctl -u agentes-runner` on Linux, `~/.agentes-runner/runner.log` on a Mac. On any computer you connected, `agentes-runner doctor` lists what it gives agents (connections, agent apps, toolchains, phones) and what needs you, and waits there until each is fixed. |

</details>

<details>
<summary><b>A public domain instead (Caddy)</b></summary>

For an instance anyone on the internet can open. The setup's **A public domain** choice
(`--network domain --domain chat.example.com`) does what follows, owner account first. By hand:

Create the owner account first, over localhost or the SSH tunnel (This machine only, below): the
first sign-up becomes the owner, so it has to happen before the domain answers. Then point a DNS
record at the server, open ports 80 and 443, and add to `.env`:

```sh
DOMAIN=chat.example.com
PUBLIC_URL=https://chat.example.com
COMPOSE_PROFILES=https
```

and run `docker compose up -d`. The `caddy` service gets a Let's Encrypt certificate for `DOMAIN` and
renews it, redirects http to https, and passes everything to the app, WebSockets included. Its
certificates are kept in the `caddy-data` volume. Caddy sends the client's address as the only value
of `X-Forwarded-For`, which the app trusts since Caddy reaches it over a private network, so leave
`TRUSTED_PROXIES` empty. While the app
restarts or is down, Caddy answers with a page that says so and opens the app again once it's back.

</details>

<details>
<summary><b>Behind your own reverse proxy (nginx)</b></summary>

Create the owner account first, as for Caddy above. Keep the app on loopback (the default) and
point the proxy at `127.0.0.1:3000`. The proxy must:

- upgrade WebSockets on `/api/ws` (browsers), `/api/machines/connect` (connected computers), and
  `/api/desktop`, `/api/terminal` and `/api/machines/stream` (agents' screens and terminals);
- accept request bodies up to 100 MB: files for the Drive (50 MB each) and agents' git pushes (up to 100 MB);
- keep sockets open: the app and its clients exchange a ping at least every 30 s, so a read timeout
  of 60 s (nginx's default) or more works;
- send the client's address in `X-Forwarded-For`.

`/etc/nginx/conf.d/agentes.conf`:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ""      close;
}

server {
    listen 80;
    server_name chat.example.com;

    client_max_body_size 110m;

    # AI apps' MCP endpoint (Apps de IA, below): small JSON requests only.
    location ~ ^/mcp/?$ {
        client_max_body_size 128k;
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_read_timeout 300s;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 300s;
    }
}
```

TLS and the http → https redirect in one line:

```sh
sudo certbot --nginx --redirect -d chat.example.com
```

Then set `PUBLIC_URL=https://chat.example.com` in `.env` and run `docker compose up -d`.

Optional: while the app restarts or is down, nginx can answer with the page Caddy shows, which opens
the app again once it's back. Download it from the app while it's up, and again after each upgrade
(straight from the app, since nginx then serves its own copy at that address):

```sh
sudo mkdir -p /var/www/agentes && sudo curl -fsSLo /var/www/agentes/unavailable.html http://127.0.0.1:3000/unavailable.html
```

Then add to the `server` block:

```nginx
    error_page 502 503 504 =503 /unavailable.html;

    location = /unavailable.html {
        root /var/www/agentes;
        add_header Cache-Control no-store always;
    }
```

Sign-in rate limits count per client address, read from `X-Forwarded-For`; wrong passwords also count
per account (10 in 15 minutes from one address, 50 from all), each count kept in one server process's
memory, so a restart starts them again and with several processes behind a load balancer each allows
that many. The app reads `X-Forwarded-For` only from a connection on loopback or a private network
(your proxy) or from an address in `TRUSTED_PROXIES`; from any other address the header is ignored and
the connection's own address counts, so a client that reaches the app directly can't pick its own. A
single value, as above, is trusted as is, and the client can't forge it (nginx replaces whatever the
client sent). With another proxy or a CDN in front of nginx, send the chain instead
(`$proxy_add_x_forwarded_for`) and list those proxies' addresses or ranges in `TRUSTED_PROXIES`,
comma-separated: the chain is read from the right past every trusted hop, and the first other address
is the client. The app never reads `CF-Connecting-IP`: with Cloudflare in front, list
[Cloudflare's ranges](https://www.cloudflare.com/ips/) in `TRUSTED_PROXIES`, or have your proxy
write `CF-Connecting-IP` into `X-Forwarded-For` for connections from those ranges only.

</details>

<details>
<summary><b>This machine only, and by hand</b></summary>

The setup's **This machine only** choice runs agentes.chat at http://localhost:3000, to try it on a
laptop. By hand, in an empty directory:

```sh
curl -fsSLO https://agentes.chat/install/docker-compose.yml
(umask 077 && printf 'AGENTES_SECRET=%s\nPOSTGRES_PASSWORD=%s\nPUBLIC_URL=http://localhost:3000\n' "$(openssl rand -base64 48)" "$(openssl rand -hex 24)" > .env)
docker compose up -d
```

The `umask` in parentheses makes `.env` readable by you alone without changing your shell's. Then
open http://localhost:3000 and create the owner account.

`.env` holds three values:

- `AGENTES_SECRET` signs sessions and encrypts every key organizations store (model providers,
  connectors, mailboxes, databases). Back it up apart from the database: a database restored without
  it has all of those keys unreadable.
- `POSTGRES_PASSWORD` goes into the database URL the compose file builds, so it stays hex.
- `PUBLIC_URL`, as above.

Tailscale by hand: add `COMPOSE_PROFILES=tailscale` and `TS_AUTHKEY=<the key>` to `.env`, and run
`docker compose up -d tailscale`. Once it has joined, this prints the server's address; put it in
`PUBLIC_URL` with `https://` in front, empty `TS_AUTHKEY`, and run `docker compose up -d`:

```sh
docker compose exec -T tailscale tailscale status --json | grep -A1 '"CertDomains"'
```

The app is published on `127.0.0.1:3000` only; `HOST_PORT` changes the port. To use it from other
machines, use Tailscale or put it behind HTTPS, or try it through an SSH tunnel first:
`ssh -L 3000:localhost:3000 your-server`. Don't serve it over plain http to other machines
(`BIND_ADDRESS=0.0.0.0`), not even on a LAN. Browsers treat http as a secure context only on
localhost, and parts of the web app need one. With no proxy in front, the sign-in rate limits count
each connection's address, but a machine on a private network can write its own `X-Forwarded-For`
(the app takes such a machine for a proxy). And Docker opens a published port past the host's firewall.

</details>

<details>
<summary><b>On this computer, without Docker</b></summary>

agentes.chat also runs as one program with its database built in, with nothing else to install: no
Docker, no Postgres to set up. The desktop app's **Run agentes.chat on this computer** does it with no
terminal (below). `install.sh` can't do it without Docker yet. On a Mac or a PC, use the app. By hand,
from a release package, further below.

- **The database is PGlite:** real Postgres compiled to WebAssembly, running inside that program,
  with pgvector. It's the same engine the tests run on, so the migrations and the queries are the
  same as with Docker.
- **Everything lives in one folder,** `~/.agentes`: the database in `db/`, uploaded files in `files/`
  (`FILES_DIR`), the settings in `.env`, the log in `logs/server.log`. Jobs already live in the
  database, and live updates run in memory.
- **Its limits:** one process, which answers queries one at a time, for a person or a small team,
  while that computer is on. It takes about 0.5 to 1 GB of memory. Each change reaches the disk before
  it's confirmed, as with Postgres, but nothing makes backups for you: copy the folder now and then,
  with it stopped (Backing up, below). Moving the database or upgrading it takes memory of about ten
  times its size (`du -sh ~/.agentes/db`): with 8 GB, up to about 500 MB. For a bigger team or a
  server that's always on, use the one-command install with Docker and full Postgres. Moving there
  later is a dump and a restore (below).

It listens on this computer only (`127.0.0.1`), and answers only at its own address (opened as
`localhost`, it sends the browser there). To reach it from your phone or a teammate's computer, put it
on your tailnet with `tailscale serve` (on this computer:
`tailscale serve --bg --https=443 http://127.0.0.1:4310`) and set `PUBLIC_URL` in `~/.agentes/.env` to
the `https://…ts.net` address it prints, then start it again. The desktop app does both for you, through
the Tailscale you installed, or uses an address of your own instead (below).

**From the desktop app** (macOS, Windows and Linux). On its first screen, under **Other ways to use it**,
click **Run free on this Mac** (this PC on Windows, this computer on Linux). On Windows the folder is
`%USERPROFILE%\.agentes`. Three steps, all in the app's one window:

1. **Who will be the owner?** Your name and email (your team sees it). **Send anonymous usage
   statistics** is on (it writes `TELEMETRY` in `~/.agentes/.env`).
2. **Where will you use it?** Only on this computer, or also on your phone and with your team. You can
   change it any time in **Settings › This Mac › Server on this Mac**.
3. **How do the phone and the team get here?** (only with the second) The app carries no network
   software of its own; pick one:
   - **Tailscale**, installed from Tailscale's own download page (on a Mac its standalone download: the
     App Store one can't share). The app reads the Tailscale on this computer; when it is missing or
     signed out, the step says what to do and waits, with no time limit, until it is connected. Then
     it shares the server on your tailnet with `tailscale serve` over HTTPS (never Funnel). Already
     connected, this step is skipped.
   - **An address of your own**: a tunnel or proxy running on this computer that leads to
     `http://127.0.0.1:<PORT>` (the step shows the port, with Copy). It must be `https://`, with no
     path. The app checks that it leads to this very server before and after moving `PUBLIC_URL` to
     it, and says why when it doesn't (not https, doesn't open, another server, an error).

It then prepares the folder and the database (the first time takes a little longer), starts it,
creates your owner account, makes this computer your agents' computer and opens agentes.chat, signed
in; with the phone and the team, it ends with the phone's QR code. The window on this computer always
opens it at `http://127.0.0.1:<PORT>`, so an outage of Tailscale or of your tunnel never locks you out
here; the phone, the team and the links the site hands out use the address for people (`PUBLIC_URL`).

- **It runs inside the app.** It starts with the app (Open at login turns on), starts again by itself
  if it stops, and stops when you quit the app (which asks first: nobody can use it until you open the
  app again). Its files come with the app and update with it; the previous version and a copy of the
  database stay in `~/.agentes`, and an update that doesn't answer within 3 minutes goes back to them by
  itself, and stays there until the next version.
- **Only its own answer counts.** Other programs and accounts on this computer can listen on its port,
  so the app trusts the server only once its own process answers there (it names itself in
  `~/.agentes/server.json`, which only you can write). Until then nothing of yours goes to that port: not
  your sign-in, not this computer's token, not your agents' connections (they pause while it is down).
  If something else holds the port when it starts, it moves to a free one. With reach on through
  Tailscale, Tailscale shares it only while it runs.
- **Agents with Commands on can reach everything on this Mac**, the server's data in `~/.agentes`
  included. Commands are on by default. Turn them off in the app's **Settings › This Mac › Folders and
  tools**.
- **No password:** the app signs you in, and on its sign-in screen **Continue on this Mac** does it again
  whenever your session ends, for as long as your account exists. For a browser on another device, add one in
  **Settings › Your account**, **Add a password**.
- **When the owner deletes their account** (**Settings › Your account**), it goes for good 7 days later,
  with the workspaces only they were in; before then, signing in and pressing **Restore account** brings it
  back. After that, with no account left, the app opens its first run on the owner step to make a new
  owner. With other accounts left, **Continue on this Mac** signs no one in, and each person signs in with
  their own email.
- **Settings › This Mac › Server on this Mac:** Restart; **Reach from anywhere**, its address for
  people with Copy and the way it goes, **Change** to pick the other way and **Turn off** (through
  Tailscale, HTTPS must be on for your tailnet, which **Open Tailscale's page** opens; on Linux, connect
  Tailscale with `sudo tailscale up`, and run `sudo tailscale set --operator=$USER` once; while
  something keeps people from it, that row says what and its one fix, and the app checks it every
  minute); the phone's QR code and inviting your team while people can reach it; the nightly backup
  and a copy elsewhere; **Back up now** (`~/.agentes/backups/agentes-<date>.tar.gz`, with the database,
  the files and `.env`), Stop, and **Stop running it here…**, which keeps its data and stops its agents
  here; **Start it here** there brings both back. Usage statistics are in **App settings**.
- **Erase and start over…**, beside it: stops it, moves `~/.agentes` whole to
  `~/agentes.chat erased <YYYY-MM-DD>` (a number after it when that name is taken), deletes its agents'
  homes for this computer in `~/.agentes-runner/orgs`, forgets its addresses and their sign-ins in the
  app, and opens the first run for a new setup with a new owner. Its workspaces go for everyone; the
  agents' files in `~/agentes` stay. Only for the folder the app made, never a terminal install's.
  To bring it back: quit the app, move a newer `~/.agentes` out of the way, rename the erased folder to
  `~/.agentes`, and set it up on this computer again. It starts with its workspaces and its owner (the
  owner key is in the folder); its agents' homes are gone, so they sign in again.
- **The Trash removes nothing.** All of the above lives outside the app, so trashing it leaves every folder
  and doesn't stop a running app. To remove it entirely, in this order: turn off **Open at login**
  (**Settings › This Mac › App settings**), quit the app (**Quit agentes.chat**: on a Mac in the agentes.chat menu or
  ⌘Q, on Windows and Linux from its icon by the clock; **Quit** if it asks; closing the window only hides
  it), delete the app, stop a server you installed in `~/.agentes` from the terminal with its own
  `~/.agentes/app/<version>/bin/agentes-server service uninstall` (quitting the app doesn't stop it), then
  delete your data, `~/.agentes`, every `~/agentes.chat erased …`, `~/.agentes-runner`
  (the agents' homes: their browsers and sign-ins) and `~/agentes` (the agents' files), and the app's own
  settings, window sign-ins and logs: on a Mac every `chat.agentes.desktop*` in
  `~/Library/Application Support`, `Caches`, `HTTPStorages`, `Logs`, `Preferences` and `WebKit`, and
  `~/Library/LaunchAgents/agentes.chat.plist`; on Windows `%APPDATA%\chat.agentes.desktop` and
  `%LOCALAPPDATA%\chat.agentes.desktop`; on Linux `~/.config/chat.agentes.desktop` and
  `~/.local/share/chat.agentes.desktop`.
- **Something went wrong?** **Copy details** copies what the app knows, the setup's steps and the end of
  `~/.agentes/logs/server.log`.
- A server you installed in `~/.agentes` from the terminal stays the terminal's: while it runs, the app
  offers **Use it** instead, and opens its owner link while it waits for its owner; when it isn't
  running, start it the way you installed it.
- **Moving it to a server:** quit the app, dump the database with the app's own copy of the server,
  then follow Moving to Docker (below) from step 2. On a Mac:
  `BUN_BE_BUN=1 /Applications/agentes.chat.app/Contents/MacOS/agentes-runner ~/.agentes/app/current/server/native.js db dump --data ~/.agentes --out agentes.sql`
  (on Linux, the deb's `/usr/bin/agentes-runner` in its place).

**Usage statistics.** Like any self-hosted install, it sends agentes.chat an anonymous usage report
once a day (Optional services and what they receive lists every field in it). To turn it off, put
`TELEMETRY=off` in `~/.agentes/.env` and start it again (the desktop app's **Send anonymous usage
statistics** switch does that), or use the switch in **Settings → General → Usage statistics**.
Installed by hand, `agentes-server telemetry` prints the next report and sends nothing (with the server
stopped); while it runs, and from the desktop app, **See what is sent** there shows the same.

**By hand.** From the first `v<version>` release, each release has a package per computer, `agentes-native-<version>-<os>-<arch>.tar.gz`
(`darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`), its Bun included, and `native.json`, which
names each package's SHA-256. Check it, then:

```sh
mkdir -p ~/.agentes/app
tar -xzf agentes-native-1.4.0-linux-x64.tar.gz -C ~/.agentes/app --strip-components 1
~/.agentes/app/1.4.0/bin/agentes-server --data ~/.agentes
```

The first start makes the folder (readable by you only) and its `.env`, with a new `AGENTES_SECRET`
and a free port from 4310, migrates the database and answers at `http://127.0.0.1:4310` (it prints the
address; `PORT` in `.env` changes it). Open it and create the owner account: the first account owns the
installation, unless `OWNER_CLAIM_SHA256` keeps it for an owner link (Configuration, Sign-up). `AGENTES_SECRET`
encrypts the keys organizations store: it travels with the folder in a backup, and changing it makes
them unreadable.

| Command (each takes `--data <folder>`, default `~/.agentes`) | Does |
| --- | --- |
| `agentes-server` | Runs it until Ctrl-C. In-progress agent runs get 20 seconds to finish. |
| `agentes-server service install` | Starts it with this computer: at login on macOS (launchd), from boot on Linux (a systemd user unit, kept after you log out). `uninstall` and `status` too. |
| `agentes-server migrate` | Updates the database to this version, then exits (every start does it too). |
| `agentes-server db dump --out agentes.sql` | The whole database as SQL. |
| `agentes-server db restore --in agentes.sql` | A dump into a folder with no database yet (or the upgrade, below). If it fails, the folder stays as it was. |
| `agentes-server db check` | Opens the database and prints what wrote it. |
| `agentes-server telemetry` | Prints the next usage report, exactly, and sends nothing. |
| `agentes-server version` | Its version, and its PGlite's and Postgres's. |

On a Mac the service starts when you log in, so a Mac mini that must come back by itself after a
power cut needs automatic login (System Settings › Users & Groups; FileVault turns it off) and **Start
up automatically after a power failure** (System Settings › Energy).

When it stops at once, its exit code says why: 3, another `agentes-server` (or another program) uses
that folder (the message names its process); 4, the database needs an upgrade (below); 5, another
program uses the port (set `PORT` in `.env`). Its log, `~/.agentes/logs/server.log`, says it too.

**Backing up.** Stop it (Ctrl-C, or `agentes-server service uninstall`), copy the whole folder
(`~/.agentes`, with the `AGENTES_SECRET` of its `.env`, which the keys stored in the database need),
then start it again (`service install`). To restore, put the folder back. A dump (`db dump`) is the
other way, for moving the data elsewhere; it holds the database, without `files/` or `.env`.

**Upgrading** is extracting the new version beside the old one, then running its `service install`
once, so the service starts the new version (by hand, start the new one on the same folder):

```sh
~/.agentes/app/1.5.0/bin/agentes-server service install --data ~/.agentes
```

When a version moves PGlite to a new Postgres major (its release notes say so), the new one refuses
the old folder with exit 4 until it is upgraded, with the server stopped: `db dump` with the old
version, then `db restore` with the new one, which keeps the old database in `backups/`, then the new
version's `service install`:

```sh
~/.agentes/app/1.4.0/bin/agentes-server service uninstall
~/.agentes/app/1.4.0/bin/agentes-server db dump --data ~/.agentes --out ~/agentes-upgrade.sql
~/.agentes/app/1.5.0/bin/agentes-server db restore --data ~/.agentes --in ~/agentes-upgrade.sql
~/.agentes/app/1.5.0/bin/agentes-server service install --data ~/.agentes
```

**Moving to Docker.** The dump restores into the Docker install's Postgres 18:

1. Stop it (`agentes-server service uninstall`, or Ctrl-C), then dump:
   `agentes-server db dump --data ~/.agentes --out agentes.sql`.
2. Install with Docker (Quick start, or This machine only, by hand), but don't start the app yet: in
   the new install's `.env`, put the `AGENTES_SECRET` of `~/.agentes/.env`, then start only the
   database, `docker compose up -d postgres`.
3. Restore into it, still empty:
   `docker compose exec -T postgres psql -U agentes -d agentes -v ON_ERROR_STOP=1 < agentes.sql`.
4. Start the app, `docker compose up -d`, copy the uploaded files into its volume, and give them to
   the app's user (the copy arrives as root's):
   `docker compose cp ~/.agentes/files/. agentes:/data/files/`, then
   `docker compose exec -u root agentes chown -R bun:bun /data/files`. Sign in as before.

</details>

<details>
<summary><b>AI apps (MCP)</b></summary>

Claude (claude.ai, Claude Desktop, the phone), Claude Code, ChatGPT, Cursor, VS Code and any other MCP client
can ask this server's agents for tasks: the person pastes the server's address, signs in as themselves,
picks a workspace, and the app can list agents and channels, send a task to an agent as that person, wait for
and read the reply, and see recent tasks. It acts with exactly the person's permissions, never approves an
agent's action (approvals stay with people in the chat) and changes no settings. It is on by default, with
nothing to configure: Settings → Apps de IA shows the address and the steps for each app.

- **The address** is `PUBLIC_URL` + `/mcp`, for example `https://chat.example.com/mcp` (`/mcp/` works too).
- **Sign-in** is OAuth 2.1 on this server itself (PKCE, the app registers on its own), which needs https
  except on `localhost`. A server reached over plain http on a LAN: use a **personal token** instead
  (Settings → Apps de IA → Tokens pessoais), sent as `Authorization: Bearer agp_…`. It works on `/mcp` only, in
  one workspace. One with no expiry takes a sign-in in the last 10 minutes.
- **Who calls from where**: claude.ai, the Claude apps and ChatGPT call from their own servers, so the server
  needs a public https address (a domain, or Tailscale Funnel: What needs a public URL). Claude Code, Cursor and
  VS Code call from the computer they run on.
- **Proxies**: the compose file's Caddy needs nothing more (answers are JSON, never streamed) and caps `/mcp`
  bodies at 128 KB. With nginx, add the `location ~ ^/mcp/?$` block shown above. Behind Cloudflare, never challenge
  `/mcp`, `/.well-known/oauth-protected-resource*`, `/.well-known/oauth-authorization-server`,
  `/.well-known/openid-configuration` and `/api/oauth/*` (a WAF skip rule: no Bot Fight Mode, no managed
  challenge, no rate limits there). On the free plan, which can't skip Bot Fight Mode per path, allow Claude's
  connector addresses (`160.79.104.0/21`) and ChatGPT's published ones with an IP Access rule.

Check it from any computer:

```sh
curl -s https://chat.example.com/.well-known/oauth-protected-resource/mcp
curl -si -XPOST https://chat.example.com/mcp | grep -i www-authenticate
npx @modelcontextprotocol/inspector --cli https://chat.example.com/mcp --transport http \
  --method tools/list --header "Authorization: Bearer agp_…"
```

The first prints the server's resource document, the second its sign-in challenge, the third the tools (with a
personal token).

</details>

<details>
<summary><b>What needs a public URL</b></summary>

On Tailscale, only devices in your tailnet reach the instance. Everything people do in the apps works
that way, and so do sign-in with Google, GitHub or Apple, connector sign-ins and connected computers:
they go through a browser or a device in the tailnet. A few services call the instance from the
internet instead, and need it public:

- Routines started by a GitHub or Sentry webhook (the address the routine shows, `/api/webhooks/…`).
- Routines started by a webhook of their own (the address on the routine's page, `/api/hooks/…`).
- A GitHub App's events (`/api/github-app/webhook`): what people write on the pull requests, issues and discussions
  agents worked on, or that name the app, wakes the agent. Without them agents don't hear GitHub, and the GitHub
  panel in **Settings → Connectors** checks the installations with GitHub when it opens.
- Composio's events (`/api/webhooks/composio`, with `COMPOSIO_API_KEY`): new mail for routines, and connector
  accounts that expired.
- A Telegram bot's messages arrive at `/api/webhooks/telegram/…` when the internet reaches the instance; otherwise the
  server asks Telegram for them every 30 seconds, which works on a private network too.
- Threads' pictures and videos: Meta fetches them from a link of this server (`/api/connector-media/…`, good for an
  hour). On a private network Threads posts text only. Meta's deauthorize and data deletion callbacks
  (`/api/webhooks/meta/…`) need it too.
- AI apps that call from their own servers (Apps de IA, below): claude.ai, the Claude apps and ChatGPT reach
  `/mcp` from the internet. Claude Code, Cursor and VS Code on a computer that reaches the server don't need it.

**Tailscale Funnel** opens the same address to the internet, still with no domain and no open port.
The whole instance becomes public, as on a domain: sign-up stays closed (the default), and the owner
account must exist first.

1. On https://console.tailscale.com/admin/acls, expand the **Funnel** section and click
   **Add Funnel to policy**. It covers your members' devices. A server added with an OAuth client
   secret is tagged: add its tag to the rule's `"target"`, as in
   `{ "target": ["autogroup:member", "tag:agentes"], "attr": ["funnel"] }`.
2. Set `TAILSCALE_FUNNEL=true` in `.env` (exactly `true` or `false`: Compose refuses any other
   value) and run `docker compose up -d`.

Check it from outside the tailnet, a phone on mobile data with Tailscale off for example:
`https://agentes.<your-tailnet>.ts.net/api/health` answers `{"status":"ok",…}`. Public DNS for the
address can take up to 10 minutes. Without the policy rule, the address stays private with no error
anywhere, so that check is the one to trust. `TAILSCALE_FUNNEL=false` and `docker compose up -d`
make it private again.

</details>

<details>
<summary><b>Configuration</b></summary>

Settings are environment variables in `.env`; the compose file hands the whole file to the app. After
a change, `docker compose up -d` recreates the app with it. Every variable is documented in
[`.env.example`](.env.example). These are the
ones a self-hosted instance usually touches:

| Variable | Default | What it does |
| --- | --- | --- |
| `PUBLIC_URL` | `http://localhost:3000` | The exact address people open. |
| `EXTRA_TRUSTED_ORIGINS` | | Other addresses this instance is opened at, comma-separated, each an origin such as `http://192.168.0.10:3000` or `https://agentes.tail1234.ts.net`. Sign-in and saving work from them too; `PUBLIC_URL` is always trusted. |
| `AGENTES_SECRET` | required | Master secret, at least 32 characters. Never change it on an instance in use. |
| `POSTGRES_PASSWORD` | required | Database password. Read by the compose file only. |
| `AGENTES_IMAGE` | `ghcr.io/agentes-chat/agentes:latest` | The image to run. A version tag or a digest holds a version. |
| `BIND_ADDRESS`, `HOST_PORT` | `127.0.0.1`, `3000` | Where the compose file publishes the app. |
| `AGENTES_MEMORY` | `8g` | The most memory the app's container may take, swap included. Over it, the kernel stops the app alone and Docker restarts it, instead of the machine swapping until something else is killed. Before that the app brakes on its own: past 70% of it its job slots stop growing, past 85% it sheds long jobs. On a machine with less than 10 GiB of memory, the setup writes three quarters of it here instead: a limit above the machine's memory never fires. With worker processes taking the runs, `4g` (More at once: worker processes). The speech server's is `SPEECH_MEMORY` (Voice messages). |
| `COMPOSE_PROFILES` | | How people reach it: `tailscale` (the setup's default), `https` (Caddy for `DOMAIN`), or neither (this machine only). Comma-separated, with other optional services: `backup` (Backups and restore), `speech` (Voice messages), `embeddings` (Search across languages). |
| `DOMAIN` | | The public domain Caddy gets a certificate for. |
| `TS_AUTHKEY` | | The auth key or OAuth client secret the server joins your tailnet with, read only until it has joined. The setup empties it then. |
| `TS_HOSTNAME` | `agentes` | The server's name in your tailnet: `https://<TS_HOSTNAME>.<tailnet>.ts.net`. After changing it, run the setup again to update `PUBLIC_URL`. |
| `TS_EXTRA_ARGS` | | More `tailscale up` flags. The setup puts `--advertise-tags` here for an OAuth client secret. |
| `TAILSCALE_FUNNEL` | `false` | `true` opens the instance to the internet at the same address (What needs a public URL). Only `true` or `false`. |
| `ALLOW_SIGNUP` | `false` | `true` lets anyone create an account. |
| `OWNER_CLAIM_SHA256` | | While no account exists, only the owner link made with it creates the first one (Sign-up, below). `OWNER_KEY_SHA256` is the desktop app's. |
| `TRUSTED_PROXIES` | | Public proxies in front of your proxy, or of the app, such as Cloudflare's ranges (see nginx above). `X-Forwarded-For` counts only from these, loopback and private networks. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | | "Sign in with Google", redirect URI `{PUBLIC_URL}/api/auth/callback/google`. `GITHUB_*` and `APPLE_*` work the same way. |
| `APPLE_TEAM_ID` + `APPLE_APP_BUNDLE_ID`, `ANDROID_APP_PACKAGE` + `ANDROID_APP_CERT_SHA256` | | For a phone app you build yourself with `EXPO_PUBLIC_API_URL` set to this server: links to its pages (a conversation, a message, a thread, an agent, a task, a routine, an approval, the inbox, settings, invitations, password resets) open in the app instead of the browser. The server then publishes `/.well-known/apple-app-site-association` (also at `/apple-app-site-association`) and `/.well-known/assetlinks.json`; your proxy must pass them through as they are, with no redirect. Several bundle ids or packages are comma-separated. The fingerprints are the SHA-256 of Google Play's app signing key and of your upload key. Without them, links open the website, as before. |
| `TERMS_URL`, `PRIVACY_URL` | | Your terms and privacy policy, linked on the sign-in and sign-up screens when both are set. `/terms` and `/privacy` on this server go to them, or say it has none. |
| `LANDING_URL` | | The agentes.chat landing page's address, which turns on its waiting list. Leave it unset. |
| `SMTP_URL` | | Email through your SMTP server: `smtps://user:password@smtp.example.com:465`, or `smtp://` for STARTTLS on 587, which is then required (`?requireTLS=false` at the end allows a relay without TLS on a trusted network). |
| `MILLIONSEND_API_KEY`, `MILLIONSEND_API_URL` | `https://api.millionsend.com` for the URL | Email through a Resend-compatible API instead: MillionSend, your own MillionSend, or Resend (`https://api.resend.com`). |
| `EMAIL_FROM`, `EMAIL_REPLY_TO` | `agentes.chat <ping@HOST>`, HOST being the host of `PUBLIC_URL` | Sender of the app's emails. Its domain must be verified with your email provider. |
| `EMAIL_ART` | `auto` | Where emails get their pictures (the logo, agents' faces): from this server's `/email/` when its address is public, else attached to each message. `attach` always attaches them, for a public address people outside still can't open (an access proxy, a VPN, an IP allowlist). |
| `FILES_DIR` | `/data/files`, set by the compose file | Folder for uploaded files, on the `files` volume. |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | | Files in an S3-compatible bucket instead, when all four are set. `S3_REGION` (default `auto`); `S3_PATH_STYLE=true` for MinIO and Garage. Videos and downloads then come straight from the bucket by short-lived signed links (an `https` endpoint only; an `http` one always goes through the server): set `S3_PRESIGNED_URLS=false` when browsers can't reach `S3_ENDPOINT` (a bucket on a private network), and the server sends every file itself. |
| `RUN_MIGRATIONS_ON_BOOT` | `true` | `false` only if you run `docker compose run --rm agentes migrate` yourself before each start. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error`. |
| `LOG_FORMAT` | `json` | `gcp` for Google Cloud Logging (`severity` and `message`). |
| `TELEMETRY` | `on` | `off` stops the anonymous usage report (Optional services and what they receive). |
| `PROBLEM_REPORT_URL` | `https://telemetry.agentes.chat/v1/problem-report` | Where **Send a report** sends a report someone chose to send. `off`: it only copies it (Optional services and what they receive). |
| `FEEDBACK_RELAY` | `true` | The apps' feedback form sends what a person writes to the agentes.chat team. `false`: no form (Optional services and what they receive). |
| `TYPESAFE_API_KEY` | | Your TypeSafe key for Jev, or an OpenRouter key (`sk-or-…`) to call the same Jev through OpenRouter (AI: plans and keys). Wins over the key added in Settings → AI and usage. |
| `COMPOSIO_API_KEY`, `COMPOSIO_WEBHOOK_SECRET` | | Your Composio project: Gmail and Outlook mailboxes and the services connected through Composio (below). |
| `COMPOSIO_AUTH_CONFIGS`, `COMPOSIO_CALLS_PER_MONTH` | `0` for the cap (none) | Auth configs of your own per toolkit (`googledrive=ac_…`), and the Composio calls a workspace may make per month. |

**Model keys.** Each organization adds its own keys (Claude, OpenAI, Gemini, DeepSeek, Kimi, Z.ai,
MiniMax, Command Code or OpenRouter) in **Settings → AI and usage**, and each agent uses one of them. Usage and cost are recorded per agent.

**Your own models.** **Other provider** there takes any server that speaks OpenAI's Chat Completions or
Anthropic's Messages: an Ollama, vLLM, LM Studio or LiteLLM next to this server, or a gateway. Give its base
address as that API's SDK takes it (`http://localhost:11434/v1` for Ollama), a key if it asks for one, then
fetch or type its models and, if you like, their prices: each model gets one test call that checks it can use
tools. A model without prices costs nothing in budgets (its tokens are still counted). Private addresses and
`http://` are allowed on a self-hosted server, unless `ALLOW_SIGNUP=true` lets anyone in; set
`MODEL_ENDPOINTS_PRIVATE` to choose (`false` allows only public https ones, what agentes.chat Cloud does).

**Servers on your private network.** Other addresses a workspace types (a custom MCP server and its sign-in,
its own bucket, a database, a mail server, a password manager, the pages its agents read) must be public,
whatever the switch above says, until you name the private ones they may reach. For a custom MCP server
on a Tailscale tailnet or a LAN:

```bash
# Tailscale's ranges, or your LAN's (192.168.1.0/24)
OUTBOUND_ALLOW_CIDRS=100.64.0.0/10,fd7a:115c:a1e0::/48
# Optional: names allowed whatever they resolve to, such as your tailnet's (needed for *.local and *.internal names)
OUTBOUND_ALLOW_HOSTS=*.tail1234.ts.net
```

Restart the server after changing them. Name the narrowest range and suffix you can: anyone who can make a name
under an allowed suffix can point it at your network. Every request is checked again when it connects, so a name
that changes after it was saved can't move it onto an address you didn't allow. Loopback (`127.0.0.1`, `::1`,
`localhost`), link-local and cloud metadata addresses (`169.254.169.254`, `fd00:ec2::254`, `100.100.100.200`) stay
refused whatever you set. An address refused for this shows in the server's log as
`outbound address refused: private network`, with its host. agentes.chat Cloud ignores both settings.

**Sign-up.** The first account is allowed unless an owner link or the desktop app's owner key holds
it (below). After it, with `ALLOW_SIGNUP=false` (the default), only invited people get in: invited by
email from **Settings → Members and invitations**. A workspace's invitation link lets nobody in by
itself, nor opens sign-up: whoever opens it asks to join, and an owner or admin approves each person.
With email set up, whoever asks first proves the address with a 6-digit code sent to it, unless
they're signed in with that address confirmed. Approving lets in at once a confirmed account with
that address when the code proved it or that account asked. Anyone else gets an email invitation
(without email, the admin gets its link to send). Keep sign-up closed on an instance reachable from
the internet. To keep the first account for its owner, set `OWNER_CLAIM_SHA256` to the SHA-256 (hex)
of a one-time token (the setup doesn't make one yet); then only `<PUBLIC_URL>/owner#claim=<token>`
creates it, with a password, and every other sign-up waits until it has. In the folder with `.env`:

```sh
token=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')
echo "OWNER_CLAIM_SHA256=$(printf %s "$token" | openssl dgst -sha256 | sed 's/^.*= //')" >> .env
docker compose up -d
echo "Owner link: <PUBLIC_URL>/owner#claim=$token"
```

The link works once, so treat it like a password until you've used it. `OWNER_KEY_SHA256` does the
same for the desktop app that runs the server on its own computer.

**Email.** Without `SMTP_URL` or `MILLIONSEND_API_KEY`, the app writes each email to its log instead
of sending it (`docker compose logs agentes | grep 'email (not sent'`), so an invitation link can
still be copied from there; email verification and password reset stay off. With either set, it
sends invitations, codes for asking to join through a link, email verification, password reset
links, and budget and approval alerts. `MILLIONSEND_API_KEY` wins when both are set.

**Password reset** needs email, so it shows only with `SMTP_URL` or `MILLIONSEND_API_KEY` set: "Forgot
my password" on the sign-in page emails a link to the web app's reset page (`/reset-password`).

**Changing an account's email** (Settings › Your account › Email). With email set up, the person types the new
address, then a code sent to the current one, or signs in again when they can't open that inbox (or when the account
never confirmed that address, which gets no code). The address changes when they open the link sent to the new one
(once, and only the newest one asked), and the old one, only for an address the account had confirmed, gets a notice
with **This wasn't me**: for 7 days, its page puts the old address back, signs every session out, disconnects the AI
apps, removes the ways to sign in added since the change and clears the password ("Forgot my password" sets the next
one). Nobody can sign up with that address meanwhile. Without email the address changes at once, with no code or link,
except one a sign-in provider confirmed, which needs email to change.

**Voice messages.** People hold the microphone and send audio; agents read its words, and the audio's words stay hidden until someone opens them on that message. The microphone shows with no engine too: a recording then goes as audio people play, and agents are told they can't hear it. As the server's owner, download the speech model to this computer in **Settings › Voice** (below), or pick a provider and paste its key there, or set it in the environment: `ASSEMBLYAI_API_KEY`, `ELEVENLABS_API_KEY`, `SONIOX_API_KEY`, `GROQ_API_KEY`, `OPENAI_SPEECH_API_KEY` or `DEEPINFRA_API_KEY`, with `SPEECH_ENGINES` for the order they are tried. With any of these, the audio goes to that provider to become text. DeepInfra is the cheapest of them, with the same Whisper as Groq. `LOCAL_SPEECH_URL` points at a server of your own that speaks the OpenAI format (Speaches, a local Whisper or Parakeet), and the audio stays with you: `LOCAL_SPEECH_API_KEY` if it asks for a key, and `LOCAL_SPEECH_WARM=on` if it loads its model on demand and can start when someone presses the microphone (`POST <LOCAL_SPEECH_URL>/warm`). Every request to it names the workspace in `X-Agentes-Org`, and one that takes more than half a minute plus twice the recording goes to the next engine. A self-hosted server has no limit on minutes. Engines hear the language in the audio: the app's language goes only to Soniox, as a hint.

**Voice messages on this computer, from Settings.** On a computer with 8 GB of memory and 2 GB free (a container's limit counts), **Settings › Voice › Download and turn on** fetches `agentes-speech` (`tools/speech-helper`, Parakeet and Whisper tiny on sherpa-onnx, about 740 MB) from this project's GitHub release, checks every file's sha256, and runs it on 127.0.0.1 as the `local` engine: no Docker service and no Python. It keeps its files beside `FILES_DIR` (`~/.agentes/speech`, or the `speech-local` volume at `/data/speech`), resumes a stopped download, frees its memory after 10 idle minutes and starts again once if it stops. Its models' licenses are in `tools/speech-helper/NOTICE` (Parakeet: CC BY 4.0).

**Voice messages on this machine.** The `speech` profile runs NVIDIA's Parakeet on this server, as agentes.chat's Cloud does: add `speech` to `COMPOSE_PROFILES` and set `LOCAL_SPEECH_URL=http://speech:8000/v1`, then `docker compose up -d`. The first pull is about 1 GB, its models included; once it has started, it needs no internet, and its network reaches only the app. Parakeet knows 25 European languages and picks the one spoken, once a language guess gives them together at least `SPEECH_LANGUAGE_MIN` (0.7); another language, an unsure guess, a recording it hears no words in, or one that arrives when every worker is taken, goes to the next engine at once, so give it one: `SPEECH_ENGINES=local,deepinfra` with `DEEPINFRA_API_KEY`, for example. Without one, a recording in another language goes out as audio with no words, and a busy server's wait for the job's retries; `SPEECH_LANGUAGE_MIN=0` then gives Parakeet every recording, unsure ones included. By default it takes up to 4 CPUs and 4 GB of memory (`SPEECH_CPUS`, `SPEECH_MEMORY`; Docker refuses more CPUs than the machine has, so set `SPEECH_CPUS=2` on a 2-CPU server), runs 2 recordings at once on 2 threads each (`SPEECH_WORKERS`, `SPEECH_THREADS`) and lets 4 more wait up to 3 seconds each (`SPEECH_QUEUE`, `SPEECH_WAIT_SECONDS`); a short note takes a few seconds. `LOCAL_SPEECH_API_KEY`, when set, is the key both sides use. The service runs `ghcr.io/agentes-chat/speech`, published with each release under the app's tags, and `AGENTES_SPEECH_IMAGE` holds a version; from a checkout, `docker build -t agentes-speech:local deploy/speech` builds it (downloading the models from Hugging Face), with `AGENTES_SPEECH_IMAGE=agentes-speech:local`.

Recordings are kept with your files, outside the Drive, for `VOICE_RETENTION_DAYS` (90 by default; 0 keeps them forever). A daily sweep then deletes the audio; the message and its words stay for agents and search, and the player says the recording is gone.

**Search across languages.** Search matches words, so a request in Portuguese misses a memory saved in English, and one in other words misses it too. Before every run an agent searches its memory with the message that started it; with vectors it finds what it needs by meaning, in any language. Set `EMBEDDINGS_PROVIDER=openai` and `EMBEDDINGS_URL` to a server with OpenAI's embeddings API, with `EMBEDDINGS_API_KEY` if it asks for a key:

| Server | `EMBEDDINGS_URL` | `EMBEDDING_MODEL` |
| --- | --- | --- |
| DeepInfra, with its key | `https://api.deepinfra.com/v1/openai` | `Qwen/Qwen3-Embedding-0.6B` (the default, $0.01 per million tokens), `Qwen/Qwen3-Embedding-8B` (the same price, better scores) or `BAAI/bge-m3` |
| OpenAI, with its key | `https://api.openai.com/v1` | `text-embedding-3-small` or `text-embedding-3-large`, asked for 1024 numbers |
| This machine, below | `http://embeddings:8080/v1` | `Qwen/Qwen3-Embedding-0.6B`, `BAAI/bge-m3` or `ibm-granite/granite-embedding-311m-multilingual-r2` |
| Ollama, vLLM or llama.cpp of your own | its address, ending in `/v1` | the name it serves the model under |

The model may give at most 1024 numbers per vector; fewer are padded with zeros. The Qwen3 models get the instruction their queries need only under their names above, so a server that names them otherwise (Ollama's `qwen3-embedding`) gets plain queries. `EMBEDDINGS_KINDS` says what gets vectors: memories (`context_item`) by default; `context_item,wiki,file,issue,action` adds wiki pages, files, tasks and the team's actions, and `message` messages, which are most of what is indexed and whose vectors would take most of the disk. The rest is found by its words. At each start, every workspace's documents of those kinds that this model hasn't embedded get their vectors in the background, so turning vectors on, changing the model or adding a kind needs nothing else. A query waits at most `EMBEDDINGS_QUERY_TIMEOUT_MS` (1.5 seconds) for its vector; when the server is late or down, that search goes on with words alone, and three failures in a row go to error reports, once. Each workspace's usage shows the vectors' cost (kind `embedding`) at the model's list price, also when the model runs on a server of your own (granite, which DeepInfra doesn't host, costs nothing there). Without `EMBEDDINGS_PROVIDER`, search is full-text, as on any install with only Postgres.

**Search across languages on this machine.** The `embeddings` profile runs Hugging Face's text-embeddings-inference on this server's CPU: add `embeddings` to `COMPOSE_PROFILES`, set `EMBEDDINGS_PROVIDER=openai` and `EMBEDDINGS_URL=http://embeddings:8080/v1`, then `docker compose up -d`. It serves `EMBEDDING_MODEL`, Qwen3-Embedding-0.6B by default; `BAAI/bge-m3` gives vectors of the same size, and `ibm-granite/granite-embedding-311m-multilingual-r2` is about twice as fast on a CPU. Its first start downloads the model from Hugging Face into its volume (about 1.2 GB for Qwen3-Embedding-0.6B), so its network reaches the internet; what it embeds never leaves this machine. By default it takes up to 2 CPUs and 3 GB of memory (`EMBEDDINGS_CPUS`, `EMBEDDINGS_MEMORY`, with `EMBEDDINGS_THREADS` threads; Docker refuses more CPUs than the machine has), in batches of at most 2,048 tokens (`EMBEDDINGS_BATCH_TOKENS`). If `docker compose logs embeddings` shows it restarting for memory, give it `EMBEDDINGS_MEMORY=4g`. On a CPU a query's vector can take a second or more, and longer while it embeds a batch, so set `EMBEDDINGS_QUERY_TIMEOUT_MS=3000`: an agent's run then starts up to 3 seconds later when the server is busy, and past that its memory search goes on words. The image is for x86-64 servers only. Nothing waits for the service: while it starts, or if it is down, search goes on words alone.

**Files.** The compose file stores uploaded files (Drive files, attachments, photos) in the `files`
volume. With all four `S3_*` variables set they go to that bucket instead, and with neither, into
Postgres. Choose before the first upload: a file stays in the store it was written to. An
organization can also keep its files in a bucket of its own (**Settings → Storage**).

**Social and ads connectors of our own (optional).** Telegram needs nothing from you: each workspace makes a bot with
@BotFather and pastes its token in **Add connector → Telegram**. X, Threads, Meta Ads and TikTok each need a developer
app you register with the vendor, their variables set as `docs/social-apps-checklist.md` says, step by step; without
them the service doesn't show as connectable.

**Services through Composio (optional).** Google Drive, Google Calendar, Sheets and Docs, Slack,
Microsoft Teams, OneDrive, HubSpot, Salesforce, Zendesk, Instagram, Facebook Pages, LinkedIn, YouTube,
Pinterest, Reddit and WhatsApp Business have no server that connects to us directly;
Asana, Figma, Canva, Intercom, Dropbox and Square have one that doesn't let us in yet. With `COMPOSIO_API_KEY`
set to the key of a project of yours at https://composio.dev, they connect through it: people sign in on
Composio's page with Composio's own app (in English, and the service's consent screen says "Composio"),
with no key to paste. Without it they don't show in **Add connector**, and the ones waiting on their
vendor show as coming soon. Composio bills your project per tool call; `COMPOSIO_CALLS_PER_MONTH` caps
each workspace (0, the default, for none), and **Settings → Usage** shows each workspace its calls this
month. To use an OAuth app of your own instead of Composio's, add it to your Composio project as an auth
config for its toolkit and set `COMPOSIO_AUTH_CONFIGS=googledrive=ac_…` (several pairs separated by
commas). Point a Composio webhook subscription at `{PUBLIC_URL}/api/webhooks/composio` and set its
secret in `COMPOSIO_WEBHOOK_SECRET` so an expired account shows "Reconnect" right away. Disconnecting
deletes the account at Composio, without revoking it at the service. Instagram connects business and
creator accounts only, and WhatsApp a WhatsApp Business account, whose id Composio's page asks for.
Composio's own LinkedIn and YouTube apps share their rate limits and daily quota with all of Composio's
customers: with heavy use, give them OAuth apps of your own in `COMPOSIO_AUTH_CONFIGS`.

**Your own MCP servers know who is calling (optional).** An MCP server you run for your own workspace
(an internal tool your agents use) gets nothing with a call but its key, and a key that leaks works from
any other workspace and from anywhere on the internet. List the server's host with a secret the server
holds too, and every tool call an agent makes to it says, verifiably, who is calling:
`MCP_CALLER_IDENTITY=tools.example.com=<secret>` (a bare lower-case host name; a secret of at least 32
characters, `openssl rand -base64 48`; several pairs separated by commas, with no spaces), then restart.
Connect the server as usual, by its address in **Settings → Connectors**. Each `tools/call` to it then
carries, in the request's `params._meta["chat.agentes/caller"]`, a JWT signed with the secret (HS256):

| Claim | What it is |
| --- | --- |
| `iss` | This instance: the origin of `PUBLIC_URL` |
| `aud` | The server's host |
| `org`, `agent`, `conn` | The ids of the workspace, the agent and the connection |
| `tool` | The tool's name, as the request's `params.name` has it |
| `args` | base64url SHA-256 of the request's `params.arguments` in RFC 8785 (JCS) form: the statement is good for this call alone |
| `run` | The run's id (absent for the rare call made outside a run) |
| `user` | The id of the person the run acts for; absent when nobody is behind it, as in a routine's run |
| `brain` | What thinks for the run: `model` for a model this server calls, else the kind of the program on a computer (`claude_code`, `codex`, …) |
| `provider` | With `brain: "model"`, the provider that model is at (`anthropic`, `openai`, …; `custom` for a workspace's own endpoint) |
| `channel`, `thread` | The ids of the conversation the run answers in and of the root message of its thread |
| `iat`, `exp`, `jti` | When it was made, 60 seconds later, and an id that is new for every call |

In your server: check the signature with the algorithm pinned to HS256, that `aud` is your host and `iss`
your instance, that `exp` hasn't passed and that this `jti` wasn't used before; then serve only the `org`
and `agent` you expect. Refuse a call with a tool error, not HTTP 401, which marks the connection as
needing to be reconnected. Listing the tools carries no statement, since no agent is calling yet, so keep
the tools' names and descriptions free of anything private. A host that isn't listed gets nothing, and
neither does a server over http or on a port other than 443.

A server that should check the statement with a public key instead (a gateway that holds no secret of
yours) is listed as `host=es256`: its statements are signed ES256 with this instance's own P-256 key,
whose public half is at `{PUBLIC_URL}/.well-known/jwks.json`, found there by the header's `kid`. The key
is derived from `AGENTES_SECRET`: a new `AGENTES_SECRET` is a new key, which such a server finds when it
fetches the JWKS again. [ADR 0181](docs/adr/0181-mcp-caller-identity.md) has the rest.

**A listed server can mark an answer as confidential (optional).** When a tool of such a server answers
with somebody's private text (a secret, a person's record), it can add
`"_meta": { "chat.agentes/confidential": true }` to that result. The run that read it goes on reading and
answers in a thread under the message that asked it, and sends nothing elsewhere: no message, mail or
post in another place, no file, task or memory, no command, browser or web. Outside that thread no agent
is given the thread's text, and neither is a person's connected AI app or a review through the operator
API. It is in no search, summary or notification, and it is removed 60 days later.
A program on a computer (Claude Code, Codex) can't be held to that, so it gets a placeholder in place of
the answer: check `brain` in the statement above before you hand such text out. The thread's text also
stays with the `provider` that first read it: an agent named there that thinks with another one stops
before it reads anything, and says so. A routine's own run that read such an answer delivers no report.
The same key from a server you did not list changes nothing. [ADR 0190](docs/adr/0190-confidential-results.md) has the rest.

**Deleting workspaces and accounts.** An owner deletes a workspace in **Settings → General**, with a
code emailed to them (with no email set up, their password instead): it turns read-only for everyone at
once, its agents stop, and it is deleted for good 7 days later. Until then any owner can restore it. An
account is deleted from **Settings → Your account**, or the account page on the phone, with the same
proof: it is signed out everywhere at once and deleted for good 7 days later, and signing in before
then restores it. The workspaces where it was the only member are deleted with it, on the same date. With Sign in with Apple, register `EMAIL_FROM`'s domain in Apple Developer › Sign in with Apple for Email
Communication (SPF and DKIM passing): someone who hid their address gets mail only from senders
registered there, so without it they would get no code. What lives outside the server stays:
the agents' folders on connected computers until the runner is removed, files in a workspace's own
bucket, a GitHub App installed on GitHub, and your database dumps until `BACKUP_RETENTION_DAYS` drops
them. With email set up, the members hear when a workspace is deleted and when it comes back.

**Operator API (optional).** For your own automation: look up any workspace or account on the
instance. Off unless `OPERATOR_API_TOKEN` is set (at least 32 characters, `openssl rand -base64 48`);
then a second listener on `OPERATOR_API_PORT` (3001) serves `/api/operator/v1`, called with
`Authorization: Bearer <token>`, and its OpenAPI document is at `/api/operator/v1/openapi.json`. That
port reaches every workspace, so never publish it or put it behind your proxy: the compose file
doesn't publish it, and containers on the same Docker network reach it as `http://agentes:3001`.
For a caller that only looks things up, set `OPERATOR_API_READ_TOKEN` too (a different value, same
length): it is accepted for `GET` requests alone and never for `GET /review/...`, and anything else
it asks for is refused (403). It still reads names, emails and IP addresses, so keep it as private.
`GET /users?q=` finds an account by part of its address or name, `GET /resolve?ref=` says what a
pasted link, an `@handle` or an id names, and `GET /orgs/{orgId}/members`, `/channels` and `/agents`
list who and what is in a workspace, never what was written there.
`GET /orgs/{orgId}/runs` lists a workspace's runs with what each waits for or failed with,
`GET /runs/{runId}/trace` shows one run step by step, `GET /orgs/{orgId}/timeline` puts a conversation's
messages, routing decisions and runs in order, and `GET /messages/{messageId}/explain` says why a message
did or did not start a run: ids, codes, times and sizes, never a message's text or what a tool was given
or answered. `GET /orgs/{orgId}/tool-calls` lists the tools a workspace's agents called (`?groupBy=tool`
for counts): which tool, whether it is the server's own or a connected app's, and how each call ended.
`GET /orgs/{orgId}/connections` lists what a workspace connected (apps, mailboxes, databases) with each
one's state and last error, `GET /orgs/{orgId}/audit` its audit log without the entries' details,
`GET /orgs/{orgId}/asks` what its agents asked of people and of each other (`?open=true` for what still
waits) and `GET /orgs/{orgId}/routines` its routines with their latest firings: never a credential, what
was asked or answered, or a routine's name or instructions. A connection's `label` is what its workspace
calls it, which is a mailbox's address or a database's host when nobody named it; an audit entry's
`targetId` is a name where the target has no id (a tool, a repository, a wiki folder).
`GET /orgs/{orgId}/notifications?userId=` lists what one person was notified of and the pushes that
carried it, never a notification's words; `GET /orgs/{orgId}/access?userId=&targetKind=&targetId=` says
whether a person reaches an agent, a channel, a task, a file or a computer, and the rule that decides;
`GET /orgs/{orgId}/unanswered` lists people's messages no run answered, each with why (`?summary=true`
for counts); and `GET /email-jobs?to=` lists the emails queued to one address with their state, never
the address, a subject or a link.
`GET /jobs` lists the job queue without the jobs' payloads (`?stuck=true` for the ones nobody took,
`?summary=true` for counts by kind and status), `GET /usage` adds up the tokens and cost of model calls
for the instance, a workspace, an agent or a run, and `GET /orgs/{orgId}/machines` and
`GET /machines/{machineId}` say what is on a computer and what waits for it: its runner and CLI versions,
its AI accounts, open tasks and waiting runs, never a token, a hostname or an address.
With the token set, the server also keeps 90 days of events for it to read (`GET /events`: sign-ups
with their email, sign-ins with their IP address and browser, workspaces, invitations, agents, emails
sent and runs finished, as metadata), and `GET /review/...` shows what one run or task did, with
credentials masked; every such read is recorded as an event. `PUT /orgs/{orgId}/standing` puts a
workspace on hold (its agents stop) or suspends it (nobody can use it, and what its agents are doing
stops), and brings it back (with `SUPPORT_EMAIL` set, its people see where to write about it); `PUT /orgs/{orgId}/agents/{agentId}/hold` stops one agent, and
`PUT /users/{userId}/block` signs an account out everywhere and keeps it out until you unblock it.
`PUT /orgs/{orgId}/deletion-hold` keeps a workspace an owner deleted from going after its 7 days (a
legal hold), closed, with everything in it, without telling it.
`GET /analytics` and `GET /analytics/connectors/{connector}` say how much each connector is used,
by day, workspace and agent, in counts the server always keeps: never what a tool was sent or answered.
`GET /analytics/work` and `GET /analytics/work/orgs/{orgId}` say how much the agents work and spend:
turns by who started them and how they ended, waits for room on a computer, reply times, and tokens by
type and who pays, with what they would cost through the API, per workspace or per agent, never what anyone wrote.
`GET /analytics/run-timings` says where the runs' time went in a window of up to 2 days (31 for one workspace):
each stage's median, p90, p99 and slowest, how turns on a computer started and how long runs waited for one, by
what the agents think with.
`MACHINE_PROVISIONING=external` (with the token) is for giving every workspace a computer of its own
from a provisioner you run: it lists the workspaces still waiting (`GET /machine-requests`), says how
far each one is, and asks for a single-use code that the computer connects with
(`POST /orgs/{orgId}/machines`): write it to a file only the runner's user can read and run
`agentes-runner pair --server <url> --enroll-file <file>` there (or pass `--enroll-file` to the installer),
which removes the file as soon as it is read. Leave it `off` and people connect their own computers.

**Reading what a workspace wrote (optional, off).** The operator API never returns what anyone wrote,
with one exception you have to switch on: `OPERATOR_API_REVEAL_TOKEN` (a third value, different from
the other two). Leave it unset unless a tool of yours needs it. Set, `POST /reveal/orgs/{orgId}` reads
one field of one record at a time (a message, a step of a run, an agent's instructions, a routine, a
task, a connection's error, what a member wrote to you), at most 2,000 characters a call, with a
reason in one line, for one of three purposes. Two the server checks for itself. For a member who
asked for help (`member_request` with the id of their support request, 30 days at most): only what
that member reads in the app. To diagnose a run that failed or got stuck (`fault` with the run's id,
14 days at most): only what hangs on that run. Never a file or a credential, and of a direct
conversation only for a member who is in it. The third, `trust_safety`, is for investigating
suspected abuse. The server has no record that could prove it, so it names no request and no run,
never opens a support request's words or what people said to each other in a direct conversation,
and is capped at 150 reads a day for the whole server. Every read is recorded before any text
leaves, in the events feed with your reason. Requests and faults show in each workspace's own audit
log at once (**Settings → Audit log**: who read what, at whose request or for which failed run,
never your reason). A read to investigate abuse shows there when you disclose it, which you owe
within 7 days and as soon as your review ends: `POST /orgs/{orgId}/content-reads/disclosure` with
your full token and `{ from, to, count }` writes one entry that says you reviewed that many items
for safety in that period. Credentials are masked, and the door takes 30 calls a minute and 100
reads of one workspace a day. `GET /orgs/{orgId}/support-requests` lists who
asked for help and when, and `POST` there records a request that reached you another way (a mail, a
call), which the audit log then shows as recorded by you. `POST /reveal/orgs/{orgId}/replies` answers
a member's support request by email, at the address of their account and in their language, never
at one you name: one of the server's four sentences (`template`) or your own words as plain text
(`text`, 2,000 characters at most, in which nothing becomes a link). It needs email set up, takes 3
replies a request and 60 a day, and is recorded in the events feed and in that workspace's audit log
(that you answered, whose request, and whether an AI assistant wrote the answer), never with its
words, which the server forgets once the email is sent or given up. Write in a reply only what that
member could read in the app. To investigate a problem in a workspace, the same token also reads more
than one field at a time, each call with a reason in one line and, if you like, your own case id
(`caseRef`): `POST /reveal/orgs/{orgId}/conversations/{channelId}/messages` (a window of up to 48
hours, 200 messages a page), `POST /reveal/orgs/{orgId}/runs/{runId}/transcript` (what the agent's
model wrote, each tool call's input and result, 200 steps a page) and
`POST /reveal/orgs/{orgId}/agents/{agentId}/settings` (an agent's instructions and settings). Each
read is recorded first, in the events feed with your reason and in the workspace's audit log without
it, and counts toward the door's limits. Credentials are masked, each message or step is cut at
4,000 characters, and what a confidential thread holds or two people said to each other in a direct
conversation is never returned. Setting the token makes you a reader of your workspaces' content: tell
them before the first read what you may read it for, and say whether an AI assistant reads with you
(`assistedByAi`). It also
makes the server keep what members write in the feedback form, and what the thing they reported
says, for 90 days beside their request. Unset, every path under
`/reveal` answers 403 and the server keeps neither: of a member's feedback it keeps only that they
asked (who, when, and which message), for a year. If you set the token and later take it away, the
door closes at once and no new words are kept; the ones already kept stay until their 90 days are up.

**Stall-and-noise report (optional).** With `OPS_REPORT_EMAIL` set (one address, or several separated by
commas) and email set up, the server emails the previous UTC day's report every day at about 01:00 UTC: for
each workspace, where agents stopped although someone waited on them (a mention that woke nobody, a run that
could only read, work an agent said it would do and didn't, a hand-off or a person left without an answer, a
limit, a background task that failed at its start) and where they acted for nothing (runs that ended without a
word, answered only a thanks, or were woken with nothing to do, with their tokens and cost), against the daily
average of the 7 days before. Workspace names and counts only, never what anyone wrote.
`docker compose exec agentes bun run report:autonomy` prints the same table at any time (`--day 2026-10-30`
for another day, `--org <workspace id>` for one workspace).

</details>

<details>
<summary><b>Optional services and what they receive</b></summary>

**The usage report.** The instance sends agentes.chat anonymous usage statistics: counts such as people,
agents, machine sizes, AI tokens used, how much data the agents' browsers send and receive, and how fast
the apps open and run, never messages, files, names or sites. The first goes about an hour after the server first starts, then one a
day at that time, restarts or not (one that came due while the server was off goes about 10 minutes
after it starts again), as JSON in a POST to `TELEMETRY_URL` (`https://telemetry.agentes.chat/v1/report`).
It passes through Cloudflare, which sits in front of agentes.chat and decrypts it on the way.
A send that fails is tried again three times within about 2.5 hours, then dropped: the next day's
report replaces it. These are all its fields:

| Field | What it is |
| --- | --- |
| `report` | The report's format: `1`. |
| `instance` | A random id made at the server's first start. Nothing else in the report identifies the server. |
| `version`, `edition`, `install` | The server's version, as `/api/health` gives it (`0.0.0` while releases aren't numbered yet); `selfhost`; `docker`, `native` or `desktop`. |
| `os`, `osVersion`, `arch`, `uptimeHours` | The server's system (`linux`, `darwin`), its version as numbers alone (a Linux or Darwin kernel's, `6.8.0`, a Windows build, `10.0.19045`; `other` when there are none), processor (`x64`, `arm64`) and hours since it started. |
| `host.size` | The machine the server runs on: its logical CPUs (`cpus`) and memory (`memoryGb`, to 0.5 GB), the disk holding the server's files (`diskGb`, to 1 GB: `FILES_DIR`, the data volume with Docker, else its working folder), and `limit` (`cpus`, `memoryGb`) when a container lets the server use less of the machine. |
| `host.container` | Whether the server runs in a container. |
| `host.load` | How busy that whole machine got over the last day, sampled every 5 minutes: the average and highest load per CPU (`loadAvg`, `loadPeak`: the 5-minute load average divided by the machine's CPUs, 1 is every CPU busy), the average and highest share of its memory in use (`memoryAvg`, `memoryPeak`, from 0 to 1), and the hours the samples cover (`hours`); `null` with no sample from the last day. |
| `organizations` | How many workspaces. |
| `people` | How many accounts (`total`), and how many used the server in the last 1, 7 and 30 days (`active1d`, `active7d`, `active30d`). |
| `agents` | How many agents, archived ones aside. |
| `computers` | The computers connected to the server and seen in the last 30 days, with agents or not (this server's own, once for all the workspaces it serves, plus the ones people connected and one given by a provisioner), one line for each `kind` (`host`, `connected`, `managed`), `os`, `arch` and `size` (as above, or `null` when their runner is too old to say), with how many computers are alike (`count`), how many `agents` use them, their last day's `load` (as above, their averages averaged and the highest peaks, or `null` when none said how busy it got in the last day), and `browserTraffic`: what the agents' browsers on them sent and received over the last day, as their Chrome counts each request's headers and body (`upMb`, `downMb`, in MB), the `hours` counted and how many of the line's computers said (`computers`), `null` when none did. Only the agents' browsers are counted, never the rest of the computer. The 50 lines with the most computers. |
| `lastDay.runs`, `lastDay.toolCalls` | Agent runs started, and tool calls they made, in the last 24 hours. |
| `lastDay.desktopMinutes`, `lastDay.terminalMinutes` | Minutes people watched or controlled agents' desktops, and had terminals open, in the last 24 hours. |
| `lastDay.models` | For each AI provider and model used in the last 24 hours (the 50 most used): `provider`, `model`, `calls`, `inputTokens` (cached ones included) and `outputTokens`. A model that isn't in agentes.chat's model list (a name someone typed, a deployment, a fine-tune) goes as `other`. |
| `lastDay.clientVitals` | How fast the apps ran since the last report, for each platform that said: the phone apps (`ios`, `android`), browsers (`web`) and the desktop app on each system (`macos`, `windows`, `linux`). How many speed reports came (`reports`), and for each measure how many values (`n`) with their median (`p50`) and 95th percentile (`p95`): the opening, to the first screen (`coldStartMs`: the desktop app from its start) and to the first rows (`firstRowsMs`), how late the app's JavaScript ran (`jsLagP95Ms`, `jsLagMaxMs`), its JavaScript heap (`heapBytes`), the memory behind the desktop app's window (`webviewBytes`), the reads after each return to the app (`getsPerReturn`) and the realtime connection's reconnects (`reconnects`). The apps send these numbers to their own server, about once at each start and each return to them, with nobody's id; the server keeps a sample of a few hundred of each until the report goes (none with `TELEMETRY=off`). |

It never holds messages, files, names, emails, hostnames, paths, prompts, IP addresses, the sites agents'
browsers visit, or ids of workspaces, people or computers (the request itself comes from your server's
address, as any request does). `docker compose run --rm agentes telemetry` (without Docker,
`agentes-server telemetry`) prints exactly the next report, whether it is on or off, and sends nothing.
In the app, **Settings → General → Usage statistics → See what is sent** shows the same. Turn it off
either way:

- `TELEMETRY=off` in `.env`, then `docker compose up -d` (the server reads it when it starts); without
  Docker, in `~/.agentes/.env`, then start it again. This wins over the switch below.
- The switch in **Settings → General → Usage statistics**. Only the installation's first account (the
  person who set it up) sees it.

**Send a report.** Where something fails (an agent's browser that doesn't open, a computer that stopped
answering, an agent's run that failed, the desktop app's server that won't start) and in **Settings → General**,
**Send a report** shows a report in full, then sends it to the agentes.chat team only when someone presses **Send**,
so it goes even with `TELEMETRY=off`. The server posts it as JSON to `PROBLEM_REPORT_URL`
(`https://telemetry.agentes.chat/v1/problem-report`); the desktop app posts its own (its cover and Settings →
This Mac → Activity) when the server is down or out of reach. Set `PROBLEM_REPORT_URL=off` and the button only copies the
report. A report holds:

| Field | What it is |
| --- | --- |
| `format`, `source`, `place` | `1`; `server` or `desktop`; where it was sent from (`browser`, `computer`, `run`, `desktop_server`, `settings`). |
| `instance` | The usage report's random id (`null` from the desktop app). |
| `code`, `step`, `happenedAt`, `timings` | What failed and at which step, as codes (`browser.no_answer`, a run's error code), when, and counts or durations the screen measured (`attempts`; from the desktop app, `opening`: how long this opening took, from the app's start to the site's first screen). |
| `versions` | The server's, the runner's (and its protocol), the desktop app's and the phone app's versions, the server's system and processor, and the browser's family and major version (`chrome 142`), never the whole User-Agent. From the desktop app, its computer's system version too, as numbers alone (`osVersion`: macOS's, Windows' build, Linux's kernel). |
| `install`, `locale` | `docker`, `native` or `desktop`; the app's language. |
| `facts` | Which settings differ from their defaults, as `config.<NAME>: "set"`, never their values (`TELEMETRY`, `INSTALL_MODE`, `NODE_ENV`, `LOG_LEVEL` and `MACHINE_PROVISIONING` by value, and `config.publicUrl` as `https`, `http` or `loopback`, never the address); how many workspaces, agents and computers; hours since the server started; migrations applied; for the computer involved, its system, processor, runner version, connection, last sign of life, pause, its coding CLIs' versions and which of its tools are on; for a run, its status, brain, turns and hop, and its error's words, scrubbed as log lines are (the computer involved is the one its turns ran on); from the desktop app, its computer's CPUs, memory and the memory behind its window (`desktop.cpus`, `desktop.memoryGb`, `desktop.webviewMb`). |
| `logs` | The last lines of the computer's `runner.log` (up to 300, from its app when it answers within 5 seconds), and the server's own last log lines from the last 30 minutes (only when the installation's owner sends it); the desktop app's server log and setup steps. Every line is scrubbed first: emails, IP addresses, keys, tokens and cookie headers masked, links cut to their origin (with any user and password in them), home folders as `~`, and the names of the server, its workspaces, computers, agents and the sender replaced by `[server]`, `[workspace]`, `[computer]`, `[agent]`, `[person]`. Lines over 1,000 characters are cut. |
| `note`, `replyTo` | What the person wrote (credentials masked) and an email for a reply, both optional and empty unless filled in. |

Never messages, prompts, tool calls, pages or files. Each person can send 5 reports an hour, and the server 20.

**Feedback.** The apps have a feedback form (**Send feedback**, at the bottom of the sidebar), and an
agent can send one when a person asks it to or agrees to its offer. Each one
goes to the agentes.chat team, who make the app, and the form says so before the person sends it.
Nothing goes by itself: only when someone presses **Send**, and only that message, as JSON in a POST to
`FEEDBACK_URL` (`https://app.agentes.chat/api/feedback/inbox`), through Cloudflare like the usage
report. It holds what the person wrote; their name and email address, to answer them; the workspace's
name and their role in it; the thing they reported and its words, when they right-clicked one and left
it in; the screen they were on (its path, with its ids), the agent open and what it thinks with, the
language, the browser, the window, the app's build and its last errors; the server's version; and up
to three pictures they added (a video isn't offered). Never a conversation, and nothing that says which
server it came from beyond the request's own address. agentes.chat mails it to its team and keeps no
copy on the server that received it. To turn it off, set `FEEDBACK_RELAY=false` in `.env` and start the
server again: the apps show no form and agents can't send any.

**Downloads and updates.** Installing and updating fetch files from agentes.chat, and those requests
carry nothing about the instance beyond what any download does: the installer
(`curl -fsSL https://agentes.chat/install`), the compose file the setup fetches into a folder that has
none (`https://agentes.chat/install/docker-compose.yml`), the packages that run it without Docker
(`https://app.agentes.chat/api/native/latest` names them, `/api/native/download/…` serves them), and
the desktop app's own updates: a check at start and every 6 hours
(`https://app.agentes.chat/api/desktop/latest`, naming its system and processor) and, when it installs
one, `https://app.agentes.chat/api/desktop/update` (its version and package type too) and
`/api/desktop/download/…`. The page that offers the app asks
for its newest version from the browser (Connect a computer, above, says what that request carries).
The instance itself downloads nothing from agentes.chat.

**Newer releases.** For whoever configures a workspace, **Settings › About** (and the phone's About screen)
asks GitHub for this repository's releases (`https://api.github.com/repos/agentes-chat/agentes-chat/releases`)
from the browser or the phone, never from the instance, at most every 6 hours. It carries no cookie and no
referrer, but, like any request a page makes to another site, it carries this instance's address (its
`Origin` header) and the browser's IP. A newer release shows there with the upgrade commands (Upgrades, below)
and, once per release, as a notice. It also says when the program on some of the workspace's computers is
newer than the instance: those computers keep working, and what's new in them comes with the instance's update.

**Help pages.** The app's help links ("How computers work", "About this computer") open the public docs at
`https://agentes.chat/docs`, in the reader's language (`/pt/docs`, `/zh/docs`, `/fr/docs`…), the same pages for
every server. They open in a new tab with no referrer and carry only the page, the language and the section, never
your server's address. An old link to `/help/<page>` on your server answers 301 to that page on the docs site
(`?lang=`, else the browser's language, else English), and the browser keeps the `#section`.

An agents' computer, this server's own included, downloads Bun from GitHub when it is set up, and, on
Linux, the packages agents' screens need from the system's own package sources; a Linux server set up
with `--system` also gets Google Chrome and its updates from Google's apt repository
(`dl.google.com`).

Besides that report and the model providers each organization chooses, the instance talks to a third
party only when you turn that service on:

| Service | Turned on by | What it receives |
| --- | --- | --- |
| Claude (Anthropic), OpenAI, Gemini (Google), DeepSeek, Kimi, Z.ai, MiniMax, Command Code | An organization's key | What an agent reads to answer: its instructions, the organization's context, recent messages, and the files and tool results it opens. Summaries and memory upkeep use the same key. |
| Another provider (OpenAI- or Anthropic-compatible) | An organization's endpoint (Settings → AI and usage → Other provider) | What the other model providers receive, sent to the address the organization typed. When it is saved, the server also reads that address's model list and makes one small test call per model. |
| OpenRouter | An organization's key | What the other model providers receive, passed on by OpenRouter to the model's own provider (the organization's OpenRouter privacy settings decide which may keep it). While a workspace has an OpenRouter key, the server also reads OpenRouter's public model list, with no key: about once an hour, and up to once a minute while agents' runs ask for a model the list lacks. |
| OpenCode | Always on | Nothing of yours: the server reads OpenCode Go's public model list, with no key, at boot and about once an hour, so that plan's model picker stays current. If the list is out of reach, the picker uses the list built into this version. |
| TypeSafe Jev | `TYPESAFE_API_KEY`, or the key the owner adds in **Settings → AI and usage** (the variable wins). Either way it is your own key, so TypeSafe bills your account; with an OpenRouter key (`sk-or-…`) the same requests go through OpenRouter, which passes them on to TypeSafe and bills your OpenRouter account. | To pick which agent answers a message nobody @mentioned: the channel's name and topic, the message (up to 4,000 characters), recent messages (up to 800 each), and the name, role, description and tools of the channel's agents. To pick an agent's model or the tools it loads: its name, role and instructions (up to 1,500 characters), the message (up to 2,000) and recent messages (up to 400 each). Also the messages and memory items it is asked to judge (a request to stop, a hand-off, a permission change, whether to archive a memory), a long run's task and latest words with the tool calls and the start of the results it may set aside, a mission's commands it is asked to rate with the mission's goal and current step, the names and descriptions of a connector's tools, and, when a message meets no AI connected, that message (up to 4,000 characters), to tell whether it asks to connect one. On agents' computers, what is on the screen it is asked to look at: the page's address, its text and a screenshot. Without it, a small model on one of the organization's API keys picks and judges instead, each person's own plan picks for their own messages on a server that had a workspace before 2026-11-18, and simple rules do the rest. Some memory and tool decisions go back to what they did before Jev, nothing guesses what to connect, and nothing is read from images. |
| Voyage AI, DeepInfra, OpenAI or another embeddings server | `EMBEDDINGS_PROVIDER=voyage` with `VOYAGE_API_KEY`, or `EMBEDDINGS_PROVIDER=openai` with `EMBEDDINGS_URL` | The text of what `EMBEDDINGS_KINDS` lists (memory items by default) as it is indexed, up to 8,000 characters each, and search queries. The `embeddings` profile keeps them on this machine. Without one, search is full-text only. |
| Web search for agents | Always on: DuckDuckGo's HTML page with no key, unless `BRAVE_SEARCH_API_KEY` (Brave Search) or `SEARXNG_URL` (your own SearXNG) is set; an agent with a browser on its computer searches there instead (Google, then Bing or DuckDuckGo) | The words an agent searches for (`web_search`). `web_fetch` opens the public pages an agent asks for, from this server: never an internal or private address. |
| Composio | `COMPOSIO_API_KEY` | Gmail and Outlook mailboxes for agents, and the services connected through it (Google Drive, Calendar, Sheets and Docs, Slack, Microsoft Teams, OneDrive, HubSpot, Salesforce, Zendesk, Asana, Figma, Canva, Intercom, Dropbox, Square, Instagram, Facebook, LinkedIn, YouTube, Pinterest, Reddit and WhatsApp Business): Composio holds those connections, and what agents read or write there passes through it, files included. IMAP mailboxes and the other connectors connect directly. |
| MillionSend or Resend | `MILLIONSEND_API_KEY` | Each email the app sends: recipients, subject and body, links included. `SMTP_URL` uses your own mail server instead. |
| agentes.chat push relay | A phone signed in to the instance: an Android phone unless `FIREBASE_SERVICE_ACCOUNT` is set, an iPhone unless `APNS_KEY` is, neither when `PUSH_SENDER` is `direct` or `off` | Once, to register the instance: its version. Then, for each push to that phone: its push token (FCM's or Apple's; for an iPhone also the app's bundle id), a title (up to 80 characters), a line of text (up to 180) and what the notification opens (ids of the workspace, conversation or request), which the relay passes to Firebase Cloud Messaging or to Apple without keeping them. |
| Firebase Cloud Messaging (Google) | An Android phone signed in to the instance (through the relay above, or directly with `FIREBASE_SERVICE_ACCOUNT`) | For each push to that phone: its FCM token, the title, the line of text and what the notification opens. Directly, also a request signed with the service account's key, for an access token. |
| Apple Push Notification service | An iPhone signed in to the instance (through the relay above, or directly with `APNS_KEY`) | For each push to that iPhone: its device token, the app's bundle id, the title, the line of text and what the notification opens. Directly, each request also carries a token signed with the APNs key. |
| Your browser's push service (Google, Mozilla, Apple, Microsoft) | Someone turns on **Notifications in this browser** (`WEB_PUSH=off` hides it) | For each push to that browser: the notification encrypted to that browser (RFC 8291), which the push service can't read, the instance's public key, and a contact for the instance: `PUBLIC_URL` when it is a public https address, else the `EMAIL_FROM` address, else agentes.chat's site. |
| A Sentry-compatible server you choose | `SENTRY_DSN`, `SENTRY_WEB_DSN`, `SENTRY_MOBILE_DSN` | Error reports, below. |
| Tailscale | `COMPOSE_PROFILES=tailscale`, or the desktop app's **Reach it from your phone and teammates** | Its coordination server keeps the server's name, tailnet addresses and public keys, as for any device in your tailnet. Connections are encrypted end to end (WireGuard), through Tailscale's relays when no direct path exists; with Funnel, visitors' connections pass through Tailscale's servers, still encrypted to this server. The HTTPS certificate comes from Let's Encrypt, which publishes the server's name in the public Certificate Transparency log. |

**Error reports (optional).** With `SENTRY_DSN` (a project's DSN on a Sentry-compatible server), the
server reports its unexpected errors: crashes, requests that fail with a 500, background jobs that fail,
socket handlers that fail, and a boot that fails. With `SENTRY_WEB_DSN`, the web app and the desktop app
report theirs, and a page that breaks shows the code of its report. The phone app reports its own to
`SENTRY_MOBILE_DSN`, else to `SENTRY_WEB_DSN`, including a view of an agent's screen that never opens. A report holds the error and its
stack, the version (`APP_VERSION`, else the server's own), `SENTRY_ENVIRONMENT`, the route as a pattern
(`/api/app/organizations/:orgId/channels`), the request id, the HTTP method and status, a job's kind and
attempt, and internal ids of the workspace, person, agent, run and computer. It never holds messages or
mail, files, prompts or what models answer, tool inputs or outputs, names, emails, IP addresses, cookies,
auth headers, request or response bodies, or keys and tokens: emails, addresses and anything like a key
are masked in error messages too, a failed database query keeps its SQL without its values, and a wiki
page's name in an address is masked. A 4xx or an expected refusal (a computer that is offline) is not an error. Errors
only: no traces, sessions or replays. Unset, nothing is reported and the reporting code isn't loaded.
Browsers send their reports straight to that server, which sees their addresses as any server they
reach does.

A Gemini key without billing lets Google use what it receives.

Connectors (MCP servers, GitHub, Linear and the others) receive what agents send them, within the
scopes you grant each agent. Installing a skill from a private GitHub repository downloads it from
GitHub on the server, with the workspace's GitHub connection (a token pasted in **Settings → Connectors** works
without an OAuth app) or the GitHub App.

</details>

<details>
<summary><b>GitHub as an app</b></summary>

Connected with a person's GitHub account, agents open pull requests and comment as that person. With the
GitHub App, they do it as the app: pull requests, issues, comments and commits come from the app's bot, each
body ends with one line naming the agent and the person it works for, and commits credit that person
(`Co-Authored-By`) when they signed in with GitHub. Where the app isn't installed, the account connection is
used, as before.

Every commit an agent makes, through GitHub or with git on its computer, ends with its own line too:
`Co-Authored-By: <agent's name> <noreply@agentes.chat>`, next to the coding CLI's own (`Co-Authored-By: Claude …`)
and the person's, never twice. It is on by default; to turn it off for the whole workspace, ask any agent ("stop
adding your co-author line to commits"), and ask again to turn it back on. On a computer the runner adds it with git
hooks of its own, handed only to the agents' processes through their environment: your own git, outside them, is
never touched, each repository's own hooks (husky's included) still run first, and Git LFS still sends the files
the agents push. That needs a runner from this release on (protocol 63); with an older one, only a chat turn's
instruction asks the agent to add it.

There are two ways to set the app up:

- **From Settings.** The server's owner opens **Settings → Connectors** and, on the card **This server's GitHub
  app**, chooses **Create the app on GitHub**. GitHub creates the app under their GitHub account with everything
  filled in, and sends them back; the app's keys are kept sealed in the database (they open only with this
  `AGENTES_SECRET`). To own it under a GitHub organization, transfer it on GitHub afterwards. Only the server's
  owner sees the card. The phone app's **Create in the browser** opens it on the web.
- **With environment variables** (they win when set): register a GitHub App by hand and set `GITHUB_APP_ID`,
  `GITHUB_APP_PRIVATE_KEY` (the PEM, raw or base64), `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`,
  `GITHUB_APP_CLIENT_SECRET` and, with a webhook, `GITHUB_APP_WEBHOOK_SECRET`. Register it with:
  - Callback URL `{PUBLIC_URL}/api/app/github-app/callback`, with **Request user authorization (OAuth) during
    installation** on.
  - Webhook URL `{PUBLIC_URL}/api/github-app/webhook`, optional: without it, agents don't hear what happens on
    GitHub, and the GitHub panel checks the installations with GitHub when it opens. Subscribe it to Issues, Issue
    comment, Pull request, Pull request review, Pull request review comment, Pull request review thread, Discussion,
    Discussion comment and Check run (an app made from Settings has them; one made before shows its owner which to
    tick, with its page on GitHub).
  - Repository permissions, read and write: Actions, Administration, Attestations, Checks, Code scanning alerts, Commit
    statuses, Contents, Custom properties, Dependabot alerts, Dependabot secrets, Deployments, Discussions,
    Environments, Issues, Merge queues, Packages, Pages, Projects (classic), Pull requests, Repository security
    advisories, Secret scanning alerts, Secrets, Variables, Webhooks and Workflows; Metadata read. Organization
    permissions: Members read, Projects read and write. Installable by any account.

Then an admin of each workspace installs it on the repositories its agents may use: connecting GitHub offers
**The agentes.chat app** first, and **GitHub repositories** in **Settings → Connectors** has **Install the agentes.chat
app** (on the web and the phone). Each account it's installed on has **Manage on GitHub**, GitHub's page where that
account's repositories are picked, and **Remove**, which also uninstalls the app from that GitHub account. Without a
GitHub account connected, the app alone is the workspace's GitHub (**Connect a GitHub account** adds one). GitHub
Projects on a personal account need an account. Admins who aren't the server's owner are told the owner can create
the app while it's missing. Only an installation made from a workspace's install links to it: one installed on GitHub
directly, or approved there from a member's request, is refused until it is removed on GitHub and installed again from
**Settings → Connectors**.

Each call an agent makes gets a token with only what its tool needs, and deleting a repository or adding a ruleset
asks a person first. An app created before has fewer permissions: add these on GitHub (the app's settings,
**Permissions & events**) and each installation's account accepts them there. Until then, what needs them goes
through the account connection, or tells the agent an admin must accept them.

</details>

<details>
<summary><b>Agent computers</b></summary>

Agents run commands and code, drive a browser, and can think with Claude Code or Codex on a
computer that runs the runner: this server itself (This server as the agents' computer, below) or
one you connect, a server, a VM or a laptop.

**Settings › Devices › Connect a device** shows the command for this instance:

```sh
curl -fsSL https://chat.example.com/api/machines/install.sh | sh
```

The computer must reach `PUBLIC_URL`: it downloads the runner from there, sends files back through
it, and clones and pushes the agents' GitHub repositories through it.
With the GitHub App set up (GitHub as an app, above) and installed for a repository, agents' computers fetch
that repository straight from github.com (a one-hour, read-only token for that repository alone)
and still push through your server, so the computer must reach github.com too; without the App,
clones go through your server. A computer runs at most two clones at once, and a clone goes on when
your server restarts. Clones fetched from github.com share a cache that is never pruned (checkouts
borrow its objects): `~/.agentes-runner/git-cache` on a single-user computer, `/var/cache/agentes-git`
on a computer that runs each agent as its own user (owned by a system user `agentes-git` the runner
makes; each agent reads only the repositories GitHub let it fetch, through an ACL, so install the
`acl` package there, or clones go without the cache). Remove a repository's folder there only once no
agent's checkout of it is left.
On Tailscale, install Tailscale on it and sign in to the same tailnet first. The runner runs on
Bun 1.3.5 or newer: the computer's own, or one the installer downloads into
`~/.agentes-runner/runtime` and checks against the SHA-256 in the script before running it (Linux
and macOS, x64 and arm64). Where it can't (another system, or no `unzip` or `python3` to unpack it),
it falls back to Node.js 22 or newer and says what that runner lacks: the agents' desktops and the
terminal. The installer prints a code and a link; open it signed in, confirm, and the computer joins
your organization. Then it installs a background service
(a systemd user unit or a launchd agent) where it can; otherwise run
`~/.agentes-runner/bin/agentes-runner start` and keep it running. Options go after `sh -s --`:
`--dir <folder>` (where agents work, default `~/agentes`), `--name <name>`, `--no-exec` (files only,
no commands) and `--no-service`.

That computer runs the commands agents execute, the browser they drive (the computer's own Google
Chrome, which must be installed there: get it from google.com/chrome; it keeps itself up to date, and
each agent uses a profile of its own, never yours), and Claude Code, Codex, Cursor's, OpenCode's, xAI's Grok
Build, Google's Antigravity CLI or Cognition's Devin CLI when an agent thinks with a subscription signed in there (OpenCode's free models need no sign-in at all).
Install the ones you want on that computer, as the user that runs the runner: Cursor's with
`curl https://cursor.com/install -fsS | bash` (it lands in `~/.local/bin`, which the runner looks in
even when its service's PATH lacks it), OpenCode's with `npm install -g opencode-ai@1.19.5`, Grok Build with
`curl -fsSL https://x.ai/cli/install.sh | bash` (it puts `grok` in `~/.local/bin` too; agents think with it only
through a Grok account added in Settings, AI and usage, never the computer's own sign-in. On Linux its sandbox needs
bubblewrap, `sudo apt install -y bubblewrap`, or Grok Build refuses to start and every turn fails; on Ubuntu 24.04 and later it also needs the AppArmor profile below), Google's
Antigravity CLI with
`curl -fsSL https://antigravity.google/cli/install.sh | bash` (`agy` in `~/.local/bin`; Gemini accounts sign in on Linux
and macOS computers, not Windows yet, each in a folder of its own (on a Mac, with a keychain of its own there), and a personal Google plan used this way is against Google's terms for
consumer plans: Gemini Enterprise or an API key avoids that), and the Devin CLI with
`curl -fsSL https://cli.devin.ai/install.sh | bash` (`devin` in `~/.local/bin`; the installer ends with Devin's own
setup, which you may skip; Devin accounts sign in on Linux and macOS computers, each in a folder of its own, and think
with the models of the person's Devin plan, ADR 0253). A runner in system mode (each agent
its own system user) needs the CLI where every agent's user can run it, not in one user's home: install it
under a shared folder and link it into `/usr/local/bin`, for example
`sudo env HOME=/opt/cursor sh -c 'curl https://cursor.com/install -fsS | bash'`, then
`sudo chmod -R a+rX /opt/cursor` and `sudo ln -sf /opt/cursor/.local/bin/agent /usr/local/bin/agent`;
OpenCode's release binary (`opencode-linux-x64.tar.gz` of github.com/anomalyco/opencode's `v1.19.5`)
extracted to `/usr/local/bin/opencode`; Grok Build with
`sudo env HOME=/opt/grok sh -c 'curl -fsSL https://x.ai/cli/install.sh | bash'`, then
`sudo chmod -R a+rX /opt/grok` and `sudo ln -sf /opt/grok/.local/bin/grok /usr/local/bin/grok`. Grok's installer
also makes `~/.local/bin/agent`, Cursor's name: where both are installed, link Cursor's `agent` last. The Antigravity
CLI the same way: `sudo env HOME=/opt/agy sh -c 'curl -fsSL https://antigravity.google/cli/install.sh | bash -s -- --skip-path'`,
then `sudo chmod -R a+rX /opt/agy` and `sudo ln -sf /opt/agy/.local/bin/agy /usr/local/bin/agy`. The Devin CLI too:
`sudo env HOME=/opt/devin sh -c 'curl -fsSL https://cli.devin.ai/install.sh | bash'`, then
`sudo chmod -R a+rX /opt/devin` and `sudo ln -sf /opt/devin/.local/bin/devin /usr/local/bin/devin`; there a Devin
account signs in once per agent.
One installed in root's own `~/.local/bin` there, or anywhere else an agent's user can't run it, is out of the
agents' reach: the computer checks each CLI as its agents' users and the apps say so, with the line that installs it
for all of them or an Install button. Where no agent reaches a copy at all, the runner installs its own pinned build
for them once an account of that CLI is on the computer (in `/opt/agentes-runner/clis`, linked from `/usr/local/bin`
unless something is already there). Agents never use a sign-in made in a terminal: Gemini, Grok, Devin and the other plans
sign in from the apps (Settings, AI and usage), once for all of their owner's agents.
Commands run as the user that runs the runner, so give it a dedicated user or a VM.
`agentes-runner tools disable commands` (or `claude`, `codex`, `cursor`, `opencode`, `grok`, `antigravity` or `devin`) turns a capability off on that
computer, and `agentes-runner folders allow <path>` shares a folder besides the agents' own.

Ubuntu 24.04 and later block unprivileged user namespaces (`kernel.apparmor_restrict_unprivileged_userns = 1`),
which the bubblewrap sandbox of Grok Build and of the Antigravity CLI's terminal needs. Allow them for `bwrap`
alone, rather than turning AppArmor off:

```sh
sudo tee /etc/apparmor.d/bwrap >/dev/null <<'PROFILE'
abi <abi/4.0>,
include <tunables/global>

profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
  include if exists <local/bwrap>
}
PROFILE
sudo systemctl reload apparmor
```

On a Linux server, the installer's `--system` option (below) installs Google Chrome from Google's apt
repository (its signing key checked against its fingerprint) when the computer has none, with a
systemd timer (`agentes-chrome-update.timer`) that upgrades it, and nothing else, every 6 hours. With the command
above, install Google Chrome yourself (on Debian and Ubuntu, the `.deb` from google.com/chrome adds
Google's repository). Computers that ran Chrome for Testing for their agents move to Google Chrome when
the installer runs again (or the runner updates, outside `--system`), and the agents stay signed in.
Without root nothing installs Chrome for you: `agentes-runner update` and the installer say so, with
where to get it, and when a computer's runner connects without a Chrome, whoever connected it gets a
notification once (with the browser switched on there).

Google makes no Chrome for Linux on ARM, so there (an arm64 server or VM) the agents' browser is the
computer's Chromium: Debian's (`sudo apt install chromium`) or Ubuntu's snap (`sudo snap install chromium`).
`--system` installs Debian's with the same update timer, and agent-browser's arm64 build.

**Desktops and terminal (Linux).** On a Linux computer each agent can have a desktop of its own, with
its browser on it, that people watch live from the agent's page and take control of when it needs a
hand (to sign in, say); and people can open a terminal there, a shell as the agent. Both need the
runner on Bun 1.3.5 or newer (the installer's, above), and the desktop needs these packages (Debian
and Ubuntu names); then turn both on at that computer:

```sh
sudo apt install --no-install-recommends tigervnc-standalone-server xauth dbus-x11 xfce4-session \
  xfwm4 xfce4-panel xfdesktop4 xfce4-settings thunar xfce4-terminal adwaita-icon-theme \
  elementary-xfce-icon-theme fonts-noto-core fonts-noto-cjk
agentes-runner tools enable desktop terminal
```

Keep `--no-install-recommends`: without it every desktop gets a screen locker nobody can unlock, more
background services, and a set of empty folders in each agent's home. `agentes-runner status` says
whether each of the two can run there and, when one can't, what is missing. `fonts-noto-cjk` is for
Chinese, Japanese and Korean, which the agent's browser and apps otherwise show as empty boxes; it takes
about 91 MB on Debian 13 and on Ubuntu 24.04 (a download of 57 MB and 61 MB), and `--system --desktop`
installs it where apt has it.

`agentes-runner desktop-check --agent <handle>` starts that agent's desktop, logs in to it and opens a
terminal, then stops what it started (stop the runner first). Agents use their desktop with the
**Use its desktop** permission, which new agents have. A desktop takes about 0.2 GB of memory, 0.8 GB
with the agent's browser on it. It starts the first time the agent, or someone watching, needs it, and
then stays on, so what a person left open there is still there later. Only when the computer runs short
of memory (under 1.5 GB free) or of displays (50) does it close the desktops nobody touched for an hour,
least used first; each starts again at its next use. An agent's desktop stops when the agent leaves the
computer (archived, or moved to another one).

Each agent's desktop has the agentes.chat look: its wallpaper and a dock at the bottom center (the mark,
which opens the apps menu, then Browser, Files and Terminal), one workspace and no desktop icons; its
terminal's prompt shows the agent's name. Browser opens the agent's own browser on its desktop, the one
it browses with, so a person who signs in to a site there signs the agent in (the first time, unless
the runner installed it as it started, it is installed first, which takes about a minute). The runner
writes the look into that desktop's own settings (`<agent folder>/.agentes/home`, or the agent's own
home with `--system`), never your user's or the computer's, so your own desktop stays as it is. For
its rounded windows, also install Orchis and the SVG loader it draws its buttons with (Debian 12 and
13, Ubuntu 24.04; `--system --desktop` installs them where apt has them); without them the desktops
use GTK's and XFCE's own theme.
Orchis takes about 42 MB on Debian 13 with what it brings along (GTK 2's theme engines among them), and
its package alone about 84 MB on Ubuntu 24.04, where it carries every color variant (the desktops use
only Orchis-Light):

```sh
sudo apt install --no-install-recommends orchis-gtk-theme librsvg2-common
```

On Debian 13 and Ubuntu 25.04 or newer, also install the dock's plugin, so an app's open windows show on
its own icon in the dock (`--system --desktop` installs it where apt has it; Debian 12 and Ubuntu 22.04
and 24.04 don't have it, and there each open window gets a button of its own after the icons):

```sh
sudo apt install --no-install-recommends xfce4-docklike-plugin
```

What a person changes on a desktop (its theme, its panel) stays until the runner writes the look again:
for a new version of the look, once Orchis, the SVG loader or the dock's plugin is installed or removed
(running the installer again with `--desktop` installs them), when the agent is renamed, or when the
agent's folder moves (without `--system`, it is renamed with the agent's handle). The runner writes it
as a desktop starts, and into a desktop that is running once nobody watches it and its agent isn't using
it: its settings change in place and its dock starts over, so nothing open on it closes. A desktop whose
agent's folder moved keeps its look until its next start (after a reboot, say).

Admins, the agent's owner and whoever its current work is for can watch. Taking control and the
terminal are for the person who connected the computer, since they act as its user: by default every
agent runs as that one user, its desktop and terminal included, so whoever uses either can read the
other agents' folders, the sign-ins on that computer and the runner's token, as the agents' commands
can. Give the runner a user of its own, or a VM. On a Linux server, the installer's `--system` option
(as root) makes each agent its own user instead. Ubuntu's systemd can't do it (`--system` refuses
there): the setup's simple mode runs every agent as one shared user, `agentes`, which sees the other
agents' folders but not yours or the server's. On x64 it also installs `agent-browser` once for all
of them, in `/opt/agentes-runner/browser` (root's, checked against the SHA-256 in the installer;
running the installer again updates it), and Google Chrome from Google's apt repository when the
computer has none, kept current by the computer's package updates. If the installer can't download
them, it goes on: each agent downloads `agent-browser` at its browser's first use, and says so when
Chrome is missing. Since its agents run as the
person who connected it, a computer leaves the organization with them when they leave, are removed or
delete their account; one installed with `--system` is the team's and stays.

**Agent isolation: which one a computer has.**

| How its runner runs | Agents work as | One agent can read |
| --- | --- | --- |
| `--system` (Linux, as root, systemd with `BPF_FRAMEWORK`) | each its own user, `ag-<8 characters of its id>`, home `/home/ag-…` (mode 700) | its own home and the shared folder, nothing of the other agents' |
| Simple mode (the setup's choice where systemd lacks `BPF_FRAMEWORK`, as on Ubuntu) | one user, `agentes`, for all of them | every other agent's folders, but not yours or the server's |
| The command above without `--system`, a Mac, Windows | the user that runs the runner: on your own computer, you | every other agent's folders, and whatever that user can |

To check one: its page in **Settings › Devices** says "Each agent works as its own user, in its own folder."
under **Details** only with `--system`. On the computer, `getent passwd | grep '^ag-'` lists one user per agent
that has worked there (each is made at that agent's first request); in simple mode there is only `agentes`.

With `--system`, what an agent clones or builds stays in its own home, which no other agent can open, so a
path handed from one agent to another leads nowhere. Hand work over as a git branch or pull request (each agent
clones the repository itself), or put it in the shared folder (`~/shared`, below). Agents there are told so.

**Lodi's computer.** Lodi, the built-in agent every member talks to, works on the workspace's own computer (this
server's own, This server as the agents' computer, below), where each person gets a place of their own. With
`--system` that place is a separate user with its own files, browser, desktop and sign-ins, which only that
person can watch or take control of, from Lodi's page. On a computer that runs every agent as one user (the
simple mode, a Mac) each place is a folder and a browser profile of that one user, as every agent's there is:
Lodi keeps each person's work in their own place and is told never to look outside it, but other agents'
commands there can read it, and only the person who connected the computer takes control of its desktop or
opens its terminal. Lodi's page says which of the two a place is. For places nobody else can read, set the
server up with `--system`. A computer a person connected becomes Lodi's only when the workspace has neither, an
admin connected it, and it is marked the workspace's on its page ("Belongs to the workspace" on, open to everyone in the workspace): a
VPS you paired works that way without this server's own runner. Turn its commands, browser or desktop
off for everyone on its page, under what it can use. The computer's shared folder is still shared: every agent
and every person's Lodi reads and writes it. Without a computer of the workspace's own, Lodi has no computer,
and its page links here.

Where others read what Lodi does (a channel, a dashboard widget, a routine that reports to a channel) it works in
one more place, shared by the whole workspace: "Lodi (shared)" on that computer (a user of its own with `--system`). Nothing of a
person's own place reaches it. A person's own place is used only for what that person asks Lodi in their own
conversation with it: a routine that reports there, or anything else nobody asked for there, has no computer.
Whoever may open any agent's computer (the admins of computers) opens it from the computer's page in Settings,
Computers. Turning all three of Lodi's computer permissions off ends that place and stops what runs there, and
turning one back on starts an empty one. The ended place's files stay on the computer's disk under a user nothing
runs as, until you delete that user.

**What an agent reaches on its computer (`--system`).** Each agent reaches the local ports its own
processes open (any port, port 0 included, on 127.0.0.1, ::1 or the computer's own addresses), and
nobody else's: another agent's listeners refuse it at once, so two agents can run dev servers, test
databases or Gradle on the same computer without seeing each other. The computer's own services refuse
agents too, except DNS: a database, an Ollama or a proxy you run there for them takes
`sudo agentes-runner services allow tcp/11434` (also `list` and `remove`; it applies within 2 seconds).
The address the runner connects to, when it is this computer's loopback (`http://127.0.0.1:3000`), the
proxies the runner itself runs behind, and ports Docker publishes on the computer's other addresses
(Caddy's 80 and 443) stay open. agentes.chat reached through something running natively on this
computer (`tailscale serve`, an nginx or a Caddy outside Docker) takes
`sudo agentes-runner services allow tcp/443` too, or agents can't push to its git. Container and VM
networks on the computer are closed to agents, except ports published on an address other than
loopback. Each agent also has its own `/tmp`, `/dev/shm` and `/run/lock`, in memory as the computer's
are (its `/tmp` in one tmpfs all agents share, a fifth of the RAM, which counts in the agents' memory), and
its own `/var/tmp` on disk (in `/var/lib/agentes-runner-tmp`), cleared of what is 10 days old (30 in
`/var/tmp`; 6 hours in `/tmp` and `/dev/shm` for an agent with nothing running), so a socket or file
another agent leaves there is out of its reach, and its own adb server port
(`ANDROID_ADB_SERVER_PORT`). Agents can't schedule cron or at jobs, which would run outside their own
folders: the runner adds their users to `/etc/cron.deny` and `/etc/at.deny` (a job one scheduled before
may keep running: `crontab -r -u ag-…` removes it). This needs Linux 5.13 or newer, nftables
(`--system` installs it) and systemd built with `BPF_FRAMEWORK` (`systemctl --version` shows
`+BPF_FRAMEWORK`, as on Debian 13; Ubuntu's doesn't, so `--system` refuses to install there): the runner
checks it at each agent's start and starts nothing of that agent's where it doesn't hold, and the
agent's work fails saying why. For Android builds, install with `--agent-uid-range 20000-20999`: that
leaves the Kotlin compile daemon's ports (17001-17999) free; with the default range it compiles inside
Gradle instead, slower. This server's own computer always keeps the default range, which its
organizations share, so Kotlin compiles inside Gradle there. Two things stay shared between agents: a
server an agent binds to `0.0.0.0` is as reachable from outside the computer as your firewall lets it
be, so agents should bind private servers to `127.0.0.1`; and abstract Unix sockets (a name, not a file)
have no owner, so a program an agent runs that listens on one without checking who connects is open to
the other agents, and an agent can take a name another agent's program wants. An X display's name taken
before a desktop starts sends that desktop to another display, but an agent holding all 50 stops every new
or restarted desktop on the computer, and on this server's own computer the names span its
organizations. A root-owned `networkLauncher` helper that gives each agent its own network namespace
closes the second ([ADR 0030](docs/adr/0030-runner-isolation.md), [ADR 0096](docs/adr/0096-agents-own-local-ports.md));
agentes.chat Cloud's computers run one, and none is installed by default.

**Memory and CPUs.** With `--system` the agents share the computer: none has memory or CPUs of its own,
so one agent's build may use every CPU and all the memory the agents have; when several want the CPUs,
each gets an equal share. All of them together stop at 75% of the RAM (50% on this server's own
computer), plus swap for a third of that, which keeps the rest for the system, the runner and, here,
the server. At that limit the kernel stops one process, usually the biggest (Chrome's pages first), and
only that process: the command it belonged to fails, and the agent is told it was most likely memory
(with systemd 253 or newer; a desktop or a task already running when you update gets this when it next
starts). What agents leave in `/tmp` holds RAM until they delete it, it ages out or the computer
restarts, at most a fifth of the RAM for all of them: past that, writes there fail with "no space". An
agent's desktop nobody used for an hour is put to rest while less than 1.5 GB is free, and one with a
command still running in its Terminal once nobody used it for a day. To keep `/tmp` on disk instead (its
small files stay in the page cache, which the kernel takes back when memory is short), add
`"agentTmpOnDisk": true` to `/var/lib/agentes-runner/config.json` as root (on
this server's own computer too, for all its organizations): each agent takes it at its first launch
after the next boot (until then it keeps the `/tmp` it has). The agents' `/tmp` is then a filesystem of
their own, made anew at every boot in `/var/cache/agentes-runner-tmp` with half of what the system disk
has free, so they can't fill that disk or take its inodes. It needs loop devices and `mkfs.ext4`
(e2fsprogs), which an unprivileged container doesn't have: there `/tmp` stays in memory.
`agentes-runner computer`, which any agent (or you) can run, prints what the computer has, what is free
for new work and which agents use the most; agents are told to run it before something heavy, to tell
the person when another agent's work leaves no room, and to stop what a finished build left running.
Gradle's and Kotlin's daemons exit after 5 idle minutes anyway (`GRADLE_OPTS` in each agent's environment).
Expo's default Android debug build fits an 8 GB computer this way, using nearly all the agents' memory.

**Containers (`--system`).** Agents can run `docker`, `docker compose` and `podman` on a computer where each is its
own user once Podman is there: `apt install --no-install-recommends podman crun uidmap passt catatonit netavark
aardvark-dns docker-compose`, and `podman-docker` for the `docker` command on a computer without Docker (where Docker
is, its `docker` talks to the agent's Podman, never to Docker's daemon), then restart the runner
(`systemctl restart agentes-runner`). Nobody joins a `docker` group, which
would make any agent root on the computer: each agent's containers are rootless Podman under its own user, run by a
containers service of its own (`agentes-containers-<uid>.service`, a systemd user manager in the agent's slice), its
images and volumes in its home, its limits the agent's share (one container's `--memory` and `--cpus` work inside
it). One that fails at every start stops after 5 tries in a minute, and the runner's log says `containers
unavailable:` and why (`journalctl -u agentes-containers-<uid>.service` has the rest); after a fix,
`systemctl reset-failed agentes-containers-<uid>.service` lets the agent's next request start it again. Each agent
gets the 65536 subordinate ids from `uid << 16` in `/etc/subuid` and `/etc/subgid`, the runner
replacing the range useradd gave it, and none if another range is in the way (the log says which). Their traffic
leaves as the agent's own uid, but a container on the host network (`--network host`) whose user inside isn't root
leaves as one of those ids: a firewall of yours that keys on the agents' uid range should treat every uid from 65536
up the same way. Containers stop when the computer restarts and come back, those with `restart: always`, with the
agent's next request. Agents on Codex, Cursor, Grok or Antigravity get none: their CLI's own sandbox is what holds
them, and the containers service runs outside it. [ADR 0169](docs/adr/0169-agents-containers.md) has the rest.

**Docker and KVM (`--system`).** With Docker's rootless install there too (Docker's apt repository: `docker-ce
docker-ce-cli containerd.io docker-ce-rootless-extras docker-buildx-plugin docker-compose-plugin`, in place of
`podman-docker` and `docker-compose`), each agent gets Docker's own daemon, rootless under its user, started by its
first `docker` command (ADR 0209): `docker`, `docker compose` and `docker buildx` are Docker's, `podman` stays Podman.
The package starts a root daemon of its own, which no agent reaches (nobody joins `docker`); stop it if you don't use
it: `systemctl disable --now docker.service docker.socket containerd.service`. Where the computer has `/dev/kvm` (bare
metal, or a VM with nested virtualization), each agent joins its group, so Android's emulator and QEMU run with KVM as
the agent; every agent's VMs are its own. Restart the runner after either.

**The shared folder.** Every computer has one folder all of its agents read and write, so what one of
them downloads, clones or installs, the others use instead of fetching it again. With `--system` it is
`/srv/agentes/shared`, owned by root and the group `agentes-shared`, which the runner makes and adds
every agent's user to; each agent also finds it at `~/shared`, in its desktop's file manager, and its
`bin/` folder at the end of its `PATH`, so a command-line tool one agent installs there (without root)
works for all of them. A tool there runs as whichever agent calls it, with that agent's files, so only
agents you trust with each other's work should share a computer; the runner itself never starts Claude
Code or Codex from there. Install the `acl` package (`apt install acl`): with it, what an agent makes there
stays writable by the others whatever its umask; without it, it stays readable only, until the agent runs
`chmod g+w`. The runner never changes anything inside the folder. On this server's own computer each
organization gets a folder and a group of its own (`/srv/agentes/shared-<id>`), so nothing crosses between
organizations. Without `--system` it is `shared` in the runner's workspace. Agents are told to look there
before downloading anything big, to keep credentials, `.env` files and sign-in folders out of it, and to
check the free space first. **Settings › Devices** shows its path, its size (measured hourly) and the
free space on the disk, and the workspace's admins get a notification when that disk passes 85%.

Mac and Windows computers get no agents' desktops: the agent's browser runs headless, and its card
shows it live. A Mac connected with the command above opens terminals
(`agentes-runner tools enable terminal`); the desktop app doesn't have them yet.

**Codex on Windows.** Codex runs on Windows itself, on a PC connected with the desktop app's **Use this PC**:
no WSL. Install it as the Windows user that runs the app, with `npm install -g @openai/codex` (or OpenAI's
installer), so `codex` is on that user's PATH; the app looks at the PATH again each time, so it needs no
restart. The app can install Claude Code there for you, but not Codex. Then sign in to ChatGPT in
**Settings → AI and usage**. What differs from Linux and macOS:

- Every turn that can run commands runs isolated, and how well depends on the Windows:
  - **Windows 11 24H2 with the August 2026 update** (build 26100.9278 or newer, `winver` shows yours) runs
    them inside Windows' own isolation (Microsoft Execution Containers): writes only in the agent's folders,
    no network.
  - **Older Windows** (Windows 10, Windows 11 without that update) runs them in Codex's own sandbox: writes
    still only in the agent's folders, but the network is blocked only through proxy settings (a program
    that ignores them still gets out), and commands can read anything the Windows user can. The AI choice
    and the computer's page say so behind an ⓘ.
  - **When neither starts** (Codex's own sandbox fails to set up on some Windows 10 computers), Codex isn't
    offered for agents on that computer and says why: give that agent Claude or an API key, update to
    Windows 11 24H2 or newer with its latest updates, or move it to a Linux computer.

  The computer checks which one works by itself, shortly after it starts, and while it runs on Codex's own
  sandbox it looks for Windows' own isolation again every 10 minutes. Lodi's turns run no commands, so they
  work on any Windows, ChatGPT included.
- Nothing asks for approval there: what the isolation refuses stays refused. Windows' own isolation has no
  network, so `git push` or a package install doesn't run from Codex's own commands. Codex's own sandbox
  blocks only what honours the proxy settings: a program that ignores them (an SSH `git push`, for one) can
  still reach the network.
- No background Codex tasks, and Codex doesn't do a mission's items there (Claude Code or the agent does).
- No plan on Windows, Codex's or Claude's, picks who answers a message (Plans, below).
- The isolation leaves the computer's own loopback open: a command can reach a service listening on
  `127.0.0.1` there.

**Grok Build on Windows.** Install it as the Windows user that runs the app, with
`powershell -ExecutionPolicy Bypass -Command "irm https://x.ai/cli/install.ps1 | iex"` (it puts `grok.exe` in
`%USERPROFILE%\.grok\bin`), then add a Grok account in **Settings → AI and usage**; a PC can hold several, each
in a folder of its own. Grok Build's own sandbox doesn't run on Windows, so there its own tools only edit files in
the agent's folder and run read-only commands (`git status`, `ls`, `grep`); every other command goes through the
agent's terminal tool, under the same command rules as Claude Code's on Windows. Lodi's turns are the same as
elsewhere.

Use HTTPS with a certificate from a public authority (Tailscale and the Caddy profile get one). Over
plain http the computer's token travels unencrypted, and the runner's background service doesn't
load extra CA certificates.

**Agents using apps on their desktops (Linux).** Besides being watched and controlled, an agent's
desktop is one it can use itself: open an app, click, type and read the screen, for apps with no API or
web version (web pages stay in its browser). It reads the screen through the desktop's accessibility
tree, so most elements have a name and a number, and finds the rest on a screenshot. Driving a desktop
runs anything as the agent, so it needs:

- each agent working as its own user on that computer (the installer's `--system` option, as root),
  never a desktop shared with the runner's user or with another agent;
- these packages (Debian and Ubuntu names), besides the desktops':

  ```sh
  sudo apt install --no-install-recommends python3 python3-gi python3-xlib xdotool scrot at-spi2-core
  ```

- the desktop and commands turned on at that computer (`agentes-runner tools enable desktop`, then
  `agentes-runner tools enable commands`);
- the agent's **Use its desktop** and **Run code** permissions, and the organization's code environment on.

The agents' desktops start with `ACCESSIBILITY_ENABLED=1` and `QT_LINUX_ACCESSIBILITY_ALWAYS_ON=1`, so
GTK, Chromium and Electron apps show their buttons and fields; Qt apps, games and canvases are found on
the screenshot only. The computer's page in the app (**Apps on the agents' desktops**) says whether
agents can use their desktops there and, if not, what is missing and the command to run;
`agentes-runner desktop-check --agent <handle>` (with the runner stopped) times a look, an action, a
screenshot and a close-up on that agent's desktop.

With Jev (**Settings → AI and usage**, or `TYPESAFE_API_KEY`), agents name targets in words, small ones
are looked at again up close on the screenshot, and checks can look at the screen's image. Without it
they act by the numbers on the screen and exact names, checks use the organization's small model on the
screen's text when it has an API key, and nothing is found on images. Each step an agent takes shows on
its message, and every app or file it opens is in the organization's audit log. Programs on one desktop
aren't isolated from each other: code the agent runs there can see its screen and keys, so agents never
type passwords into desktop apps; a person signs in with take control, and the sign-in stays in the
agent's home. Mac and Windows computers have no desktop use.

**This server as the agents' computer.** The machine agentes.chat runs on can be a computer too, for
the organizations the installation's first account made and is an owner or an admin of. The setup
does it by default, after asking: on Linux each agent gets a user of its own with a screen (as root,
with systemd built with `BPF_FRAMEWORK`: yes by default with apt-get and 4 GB of memory or more, no by
default otherwise, saying why; where systemd lacks `BPF_FRAMEWORK`, as on Ubuntu, it offers **simple
mode** instead: every agent works as one user, `agentes`, made without sudo, so they see each other's
folders but not yours or the server's; its service is a user unit kept running with
`loginctl enable-linger`, with its own copy of the token in `/home/agentes/host-computer-token`),
and on a Mac agents work as you, in folders of their own, with a browser, Claude Code and Codex, and
commands on unless you say no. It writes `HOST_COMPUTER_TOKEN` to `.env` and to
`host-computer-token` beside it (readable by you only), installs what runs the agents there from the
address the app is published on (`BIND_ADDRESS` and `HOST_PORT`), and waits for it to answer, up to
90 seconds. Running the setup again leaves it running while it answers and is up to date, and sets it
up again when agentes.chat brings a newer version. Answering no leaves `HOST_COMPUTER_TOKEN=` empty,
so the setup doesn't ask again; `--computer yes` on a later run turns it on, and `--computer no`
after a yes empties the token, removes `host-computer-token` and prints the command that removes the
service. It's skipped, saying why and what to do instead, while sign-up is open (`ALLOW_SIGNUP=true`) or a provisioner gives
every workspace its computer (`MACHINE_PROVISIONING=external`), since the server won't start with the
token then; on Linux without root or systemd; inside the image; and on a machine already connected as
a computer, whose connection stays as it is.

**What the agents need there.** On Linux the setup then checks what the agents use on that machine:
their browser (Google Chrome, or Chromium on ARM, where Google makes none), the packages for their
screens (Xtigervnc and XFCE), Claude Code and Codex. It says what's there and asks about each one missing,
yes by default (`--requirements all`, `none` or a list such as `browser,claude` answers for all; without
a terminal, yes). System mode's installer brings the browser and the screens itself, so only Claude Code
and Codex are asked about there. It installs them as root with the computers' installer
(`curl -fsSL http://127.0.0.1:3000/api/machines/install.sh | sh -s -- --requirements browser,desktop,claude,codex`,
which also works by hand): Chromium from Debian's apt, or Ubuntu's snap where apt has none; Claude Code
with Anthropic's installer, copied to `/usr/local/bin`; Codex's whole package from the latest release
of OpenAI's `codex` on GitHub, in `/usr/local/lib/codex`, linked from `/usr/local/bin`. Running the
setup again installs nothing that's there; Claude Code and Codex update themselves where they can, or
with that command. A Codex an earlier setup installed as its lone binary can't run code mode (its
agents fail on a missing `codex-code-mode-host`): `--requirements codex` installs it again, whole.

By hand on Linux (a server set up before, say): set a token in `.env` and give the same one to the
agents' computer, as root, in the folder with `.env` (3000 is the app's port, `HOST_PORT` if you
changed it):

```sh
(umask 077 && openssl rand -base64 48 | tr -d '\n' > /root/host-computer-token)
echo "HOST_COMPUTER_TOKEN=$(cat /root/host-computer-token)" >> .env
docker compose up -d
curl -fsSL http://127.0.0.1:3000/api/machines/install.sh | sh -s -- --system --desktop \
  --server http://127.0.0.1:3000 --host-token-file /root/host-computer-token
```

Within a minute it shows as "This server's computer" in each of those organizations, and agents
without a computer start using it; admins stop it per organization there. `HOST_COMPUTER_TOKEN` can't
be set with `ALLOW_SIGNUP=true`, and a new token retires the old one's connections when the server
restarts. Its agents reach the app at the address the runner connects to and the ports Docker publishes
on public addresses (Caddy's 80 and 443), never Postgres or the containers' network; a service you run
natively on this machine for them takes `sudo agentes-runner services allow tcp/<port>` (`tcp/443` for
agentes.chat behind a `tailscale serve`, an nginx or a Caddy outside Docker). The Kotlin compile daemon
doesn't run there: the computer keeps the default uid range, and Kotlin compiles inside Gradle.

The agent browser opens an offline new tab in its responsible person's language, with no outside request.
A computer on your server never measures or reports its public address: only a workspace's managed computer
(`MACHINE_PROVISIONING=external`) does. The system runner's network options for integrators are in
[ADR 0030](docs/adr/0030-runner-isolation.md#addendum-browser-start-page-and-network-options).

</details>

<details>
<summary><b>AI: plans and keys</b></summary>

**API keys.** Each organization adds its own provider keys in **Settings → AI and usage**. They are
stored encrypted with a key derived from `AGENTES_SECRET`, never sent back to a browser, and every
model call goes through the server, which records its usage and cost per agent.

**Jev (optional).** Jev is a fast model by TypeSafe that agentes.chat asks small questions: who should
answer a message nobody @mentioned, how a new memory relates to the old ones, where a button is on an
agent's screen. With it, unmentioned messages are routed even when agents think only with plans,
memory spots repeats said in other words, and agents find buttons from a description and on
screenshots. The person who set up the server adds the key in **Settings → AI and usage** (the setup
asks once), or puts it in `.env` as `TYPESAFE_API_KEY`, which wins. It is stored encrypted like
provider keys and never sent back to a browser. TypeSafe bills your account: US$ 0.042 per million
tokens read, about US$ 0.0001 per routed message. An OpenRouter key (`sk-or-…`) works too: the same
Jev, called and billed through OpenRouter at the same price, and the open workspace's OpenRouter key
can turn it on with one press. Without it, see https://agentes.chat/docs/jev#without.

**Plans.** An agent can think with a Claude or ChatGPT subscription instead of a key, on a connected
computer: Claude Code or Codex signs in there with the provider's own flow. Each account is a folder
on that computer, `<runner home>/accounts/<kind>/<id>` (`~/.agentes-runner/accounts/…` for a runner
installed with the command), and its sign-in never leaves it. The server keeps only the account's
name, email, plan, status and usage (how much of each limit is used, and when it resets, as the CLI
there says it). The code pasted when signing in from a browser is encrypted there to a
key made on the computer and relayed without being stored, so the server can't read it. A personal
plan is meant for its owner: answering other people with it may go against the provider's terms.
A plan never picks who answers a message on a server installed from 2026-11-18 on: without Jev or an
API key that has a small model, simple rules pick. On a server that already had a workspace before that
version, with no Jev and no API key that has a small model, a plan still picks who answers its owner's
own messages that mention nobody: Claude Code or Codex reads the message and the few before it on that
computer, with every tool off, in a few seconds, and only while nothing else runs on that sign-in. It
never picks for other people's messages, a sign-in made with an API key never picks, and a Windows
computer doesn't pick yet.

**Coding plans.** A GLM Coding Plan, Kimi Code, MiniMax or OpenCode Go key thinks through Claude Code
on that computer, in its own account folder: the key is encrypted in the browser to the computer and
kept only in the folder (`provider.json`, mode 600); the server keeps its last 4 characters. Where a
turn's requests go comes from the runner's own list of plans, not from anything a project can set.
Each person adds them in **Settings → AI and usage**.

**One sign-in for all of your agents.** An account signed in once on a computer thinks for every agent
you give it there, with no other sign-in (**Use for…** in **Settings → AI and usage**, or the account
in an agent's **Who thinks**). With every agent running as the runner's own user, that is any account.
With `install.sh --system`, a Claude sign-in made for all agents is `claude setup-token`'s token,
kept in the account's folder (`token.json`, mode 600), which only root opens, and a coding plan's key
stays in `provider.json` there the same way. Each turn's Claude Code runs in a folder of that agent's
own and reads the token on a file descriptor as it starts, never from its environment, so the
commands it runs don't get it; a key goes in its environment. When the agent moves to another account
or brain, or the account is disconnected, the processes that had it close. A ChatGPT sign-in made for
all agents is Codex's own `auth.json` there, and a Gemini one the Antigravity CLI's own sign-in file:
each turn gets a copy in the agent's own folder (Gemini's goes when that agent's turns on it end, or,
if its worker was killed mid-turn, when its next worker starts). Disconnecting a Claude account
deletes its token from the computer: to end it on Claude too, revoke it in Claude's settings.

**Who can reach an account.** With every agent running as the runner's own user (the default
install), any agent on that computer could reach every account folder there; the runner keeps them
out of what agents read, but the OS doesn't. With `install.sh --system` each agent is its own user:
a sign-in made for all agents stays root's, and its token or key reaches only the turns of the agents
that think with it; any other account folder belongs to the user of the agent that thinks with it,
only while it does. Taking control of an agent's desktop or opening its terminal is a shell as that
user: in the default install only the person who paired the computer can, and with `--system` admins
and the agent's owner can, but only its owner while the agent thinks with their plan.

**Several workspaces on one server, each with its own AI accounts.** One server holds any number of
workspaces: a person you invite (Sign-up, under Configuration) can make one of their own.

- **API keys are per workspace**: each adds its own in **Settings → AI and usage**. The server's own keys
  (`PLATFORM_ANTHROPIC_API_KEY` and the other `PLATFORM_*_API_KEY`) serve every workspace that has none of its
  own: leave them empty to keep the workspaces' bills apart.
- **A plan sign-in** (Claude, ChatGPT…) is made on a computer, from one workspace, and belongs to the person
  who made it. Only that workspace's agents think with it, and it stays on that computer.
- **This server's own computer serves only the workspaces the installation's first account made** and is
  an owner or admin of. A workspace someone else made gets no agents on it, even if they make you an admin
  there: connect a computer from that workspace (**Settings › Devices**), such as their own PC with the
  desktop app, or a server or VM of theirs.
- **`--system` isolates agents from each other on one computer.** It doesn't separate subscriptions, and
  workspaces on computers of their own don't need it. Without it, every agent on a computer runs as one user,
  whichever workspace it is in, and can reach every sign-in there (Who can reach an account, above).
- Whoever has root on the server can read everything, encrypted keys included (`AGENTES_SECRET` is in
  `.env`): this keeps accounts apart, not people who don't trust the server's owner.

**Backups.** Leave `<runner home>/accounts`, and the CLIs' own `~/.claude` and `~/.codex`, out of the
computer's backups: they hold sign-ins. The server's database never has them.

</details>

<details>
<summary><b>Upgrades</b></summary>

Download the compose file again with each release, since a release can change it, then pull and
restart. Take it from the release's tag (here `v1.2.3`, the newest on the
[releases page](https://github.com/agentes-chat/agentes-chat/releases)), so it matches the image:

```sh
curl -fsSLO https://raw.githubusercontent.com/agentes-chat/agentes-chat/v1.2.3/docker-compose.yml
docker compose pull
docker compose up -d
```

`https://agentes.chat/install/docker-compose.yml`, the one the setup downloads, is the file of the
build agentes.chat runs, which follows `main` and can be ahead of the latest release.

Keep your settings in `.env` and never edit `docker-compose.yml`, so replacing it loses nothing.
Anything a variable can't set goes in a `docker-compose.override.yml` beside it, which Compose merges
on its own.

Migrations run when the new version starts, so that is the whole upgrade for a small instance. The
compose file runs `ghcr.io/agentes-chat/agentes:latest`, the latest release, for amd64 and arm64;
`:1.2.3` and `:1.2` tags exist alongside it, and `:edge` is built from every push to `main` that
passes CI. To hold a version, set `AGENTES_IMAGE` in `.env` to a version tag or a digest
(`ghcr.io/agentes-chat/agentes@sha256:…`), and keep that version's compose file. This prints the digest you have:

```sh
docker image inspect --format '{{index .RepoDigests 0}}' ghcr.io/agentes-chat/agentes:latest
```

For a big jump, migrate first from a throwaway container. If a migration fails, the running version
keeps serving instead of a new one that won't start:

```sh
docker compose pull
docker compose run --rm agentes migrate
docker compose up -d
```

A migration that builds an index on a big table does it without stopping writes. It can take minutes
with nothing in the log after `applying database migrations`, and it waits for a dump or another long
transaction to end; cut short, it runs whole again at the next start. If `migrate` stands still and
the app is down, the app restarted while it ran: on 0.1.1 or older, a starting app waits for the
migration in a way the migration waits for too, so neither ends. Stop `migrate` with Ctrl-C and run
`docker compose up -d`: the new version finishes the migration as it starts.

Migrations only go forward, and a version refuses to start on a database that a newer one migrated.
Take a dump before a big jump (Backups below): rolling back is the previous pin plus that dump.

The compose file pins the Postgres image too, by version and digest, so the database image changes
only when a release's compose file moves that pin. The new file, `docker compose pull` and
`docker compose up -d` then recreate the `postgres` container on the new image, keeping the `pgdata`
volume. That covers Postgres 18 minor releases and pgvector updates; a new Postgres major version
can't open the old data directory, so moving to one takes a dump and a restore into a new volume.

</details>

<details>
<summary><b>Rebooting the server</b></summary>

A reboot stops every container at once, so Postgres can go before the app saves the runs in
progress. Stop the app first: runs get up to 20 s to finish, and the rest are saved and go on when it
starts again.

```sh
docker compose stop agentes
sudo reboot
```

A container stopped by hand stays stopped after the reboot. Start it again in the install directory:

```sh
docker compose up -d
```

An uptime check from outside the server on `https://<your address>/api/health` is worth having: it
answers 200 only while the app and its database are up, so it tells you when the server doesn't come
back. On Tailscale, run it from another device in your tailnet.

</details>

<details>
<summary><b>More at once: worker processes</b></summary>

The app runs its jobs (agents' runs, routines, messages' routing, notifications, emails) in its own
process: 48 at once to start with, 12 of them kept for the quick ones. While jobs wait for a slot, it
gives itself more, every 30 seconds: agents' runs as far as half of its memory holds them, about 4 MB
each while they wait on their model or their computer, and quick jobs up to 4 per database connection
(`DATABASE_POOL_MAX`), never while its processor, its database or its memory is what jobs wait on, and
never past 8 jobs per database connection in all (`OUTBOX_MAX_IN_FLIGHT_CEILING` sets another ceiling).
Its memory is its container's limit when it has one; beside Postgres and the speech server on one
computer, it counts only what it holds and what was free there when it started. After a restart, the
runs left waiting start over its first minute, not all at once. Give it at least one database
connection per 4 job slots (the default 20 is enough for the default 48): it warns as it starts when
`DATABASE_POOL_MAX` is lower.
Workspaces take turns, so one workspace's burst of routines makes only that workspace wait. When jobs
keep waiting anyway, the log says so, with `add a worker process`, and so do the error reports when
they are on (`SENTRY_DSN`).

A worker process runs jobs only: it answers its health check and nothing else over HTTP, and leaves
pushes to the app, the process that knows who has the app open. Add one next to `agentes` in the
compose file, with the same image and settings. It leaves the migrations to the app and starts once the
app is up:

```yaml
  agentes-worker:
    image: "${AGENTES_IMAGE:-ghcr.io/agentes-chat/agentes:latest}"
    env_file: .env
    environment:
      DATABASE_URL: "postgres://agentes:${POSTGRES_PASSWORD}@postgres:5432/agentes"
      FILES_DIR: /data/files
      SERVER_ROLE: worker
      RUN_MIGRATIONS_ON_BOOT: "false"
    volumes:
      - files:/data/files
    depends_on:
      postgres:
        condition: service_healthy
      agentes:
        condition: service_healthy
    networks: [default, speech]
    restart: unless-stopped
    mem_limit: "${AGENTES_WORKER_MEMORY:-8g}"
    memswap_limit: "${AGENTES_WORKER_MEMORY:-8g}"
    stop_grace_period: 40s
    init: true
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    read_only: true
    tmpfs:
      - /tmp
```

Then `docker compose up -d`. Every process takes jobs from the same queue in Postgres, each job on one
process at a time (a job whose process stopped mid-way runs again once its lease ends, which jobs are
written for), so each worker adds as many jobs at once as the app runs. Each process keeps up to
`DATABASE_POOL_MAX` connections (20), plus one it listens on: keep their sum under Postgres's
`max_connections` (100 in the compose file's Postgres). Before a reboot, stop the worker with the app
(`docker compose stop agentes agentes-worker`). A worker on another computer needs the app's files
where it can reach them (`S3_*`, or Postgres without `FILES_DIR`), and one on the app's computer
outside Docker a `PORT` of its own. The built-in database (on this computer, without Docker) belongs
to one process and takes no worker.

Each process brakes before the kernel stops it: its job slots stop growing past 70% of its container's
memory limit and its long jobs shed past 85%, so the limit is what decides when. Once workers take
the runs, the app mostly holds the open apps' connections: give it `AGENTES_MEMORY=4g` and
`OUTBOX_MAX_IN_FLIGHT_CEILING=32`, and each worker its own `AGENTES_WORKER_MEMORY` (`8g`, as above).
A process that still grew past its limit is stopped alone and restarts, and every app on it
reconnects to the others, instead of the whole machine swapping.

When a process is overloaded (its event loop late by over `LOAD_SHED_EVENT_LOOP_MS`, or a database
connection slower than `LOAD_SHED_DB_WAIT_MS` to come), it turns new connections and the apps' reads
away with a 503 and a `Retry-After` of 5 to 15 seconds, and the apps try again then; writes and open
connections carry on. With `LOAD_SHED_MAX_SOCKETS` apps connected, it turns only new connections away.
Either way its `/api/health` says `overloaded`
(still with a 200) meanwhile, and `/api/health?load=1` answers 503: point the active health check of a
reverse proxy in front of several app processes at that one (Caddy: `health_uri /api/health?load=1`),
so it sends new requests to the others. Never on a single process's check: it would take out the only one.

</details>

<details>
<summary><b>From source</b></summary>

To run your own changes, or before anything is published to GHCR and npm, build the image and the
setup from a checkout. You need Git, Docker and [Bun](https://bun.sh) (`packageManager` in
package.json names the version):

```sh
git clone https://github.com/agentes-chat/agentes-chat.git
cd agentes-chat
bun install
bun run --filter '@agenteschat/setup' build
docker build -t ghcr.io/agentes-chat/agentes:latest .
mkdir -p ~/agentes && cp docker-compose.yml ~/agentes/
AGENTES_INSTALL_SETUP=$PWD/packages/setup/dist/index.js sh install.sh --dir ~/agentes
```

The image gets the tag the compose file runs, so Compose finds it on this machine and pulls nothing
for it. The compose file copied from the checkout matches the image you built; the setup keeps a
compose file it finds and downloads one only when the folder has none. `AGENTES_INSTALL_SETUP` makes
install.sh run your build of the setup with its pinned Bun instead of the published package. When
Docker needs root on Linux, run that line as `sudo env AGENTES_INSTALL_SETUP=… sh install.sh …`:
sudo drops the variable otherwise. For the backup profile, build its image too:
`docker build -t ghcr.io/agentes-chat/backup:latest deploy/backup`.

To upgrade, `git pull`, build the image again, copy `docker-compose.yml` again, then
`docker compose up -d` in `~/agentes`. Skip `docker compose pull` with a local image: it replaces it
with the registry's (or fails while nothing is published). `docker compose pull postgres` updates
the database image alone. The build installs every workspace's dependencies and builds the web app,
so it needs more memory than running the image. The image keeps the checkout's file permissions and
runs as an unprivileged user, so on a host whose umask is stricter than 022, clone and pull under
`umask 022` (for example `(umask 022 && git pull)`).

</details>

<details>
<summary><b>Backups and restore</b></summary>

An instance is three things: the database, the `files` volume (uploaded files, with the compose
file's `FILES_DIR`), and `AGENTES_SECRET`. Keep the secret apart from the dumps: a dump restored
without it has every stored key (model providers, connectors, mailboxes, databases) unreadable, and
anyone who holds both can read those keys.

**Every day, to a bucket.** The `backup` service dumps the database at 03:00 UTC to a bucket on
Cloudflare R2 or another S3-compatible store, and deletes dumps older than `BACKUP_RETENTION_DAYS`
(14 by default). To lose less than a day if the server is lost, dump more often:
`BACKUP_INTERVAL_HOURS=6` dumps at 03:00, 09:00, 15:00 and 21:00 UTC, and `1` every hour. Each dump is
the whole database, so with hourly dumps a shorter `BACKUP_RETENTION_DAYS` keeps the bucket small. While
a dump runs, an upgrade's migration that changes a table waits for it to end, and the app's requests to
that table wait behind the migration: once a dump takes minutes, upgrade between dumps.
Create a private bucket for the dumps alone, since they hold every message, and a key that can read,
write and delete in it. Then add to `.env`:

```sh
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_BACKUP_BUCKET=agentes-backups
```

**Encrypted dumps (optional).** A dump leaves the server as `pg_dump` wrote it unless
`BACKUP_AGE_RECIPIENT` holds an [age](https://age-encryption.org) public key (`age1…`): then each dump
is encrypted to that key before it is uploaded, as `agentes-<stamp>.dump.age`, and the bucket's key
alone can't read it. Only the public key sits on the server, so create the pair somewhere else
(`age-keygen -o key.txt`, which prints the public key and keeps the private one in `key.txt`) and keep
the private key apart from the server and from the bucket: a dump whose key is lost can't be restored.
Add the public key to `.env` and run `docker compose up -d`:

```sh
BACKUP_AGE_RECIPIENT=age1...
```

Restoring needs `age` on the machine that restores (`apk add age`, `apt install age` or
`brew install age`) and that private key. Switching either way is safe: `list` and the retention cover
both names, and the dumps already in the bucket stay as they are.

Add `backup` to `COMPOSE_PROFILES` too, comma-separated: `COMPOSE_PROFILES=tailscale,backup` on
Tailscale (the setup's default), `https,backup` with Caddy, or `backup` alone. Running the setup
again keeps it. Run `docker compose up -d`: the first dump runs right away, unless the bucket has one
from the last 26 hours (the interval plus 2), and `docker compose logs backup` shows each one. These
`S3_*` values also serve file storage when `S3_BUCKET` is set, so the key then needs both buckets.
Outside R2, set `S3_PROVIDER` to rclone's name for the store (`AWS`, `Minio`, `Other` and so on) and
`S3_REGION` if it needs one. The service runs `ghcr.io/agentes-chat/backup`, published with each
release under the app's tags; `AGENTES_BACKUP_IMAGE` holds a version the way `AGENTES_IMAGE` does.

```sh
docker compose run --rm backup now     # a dump right away, before a big upgrade for example
docker compose run --rm backup list    # the dumps in the bucket
```

The dumps cover the database, files kept in Postgres included. Files in an S3 bucket stay there;
files in the `files` volume need the commands below.

**By hand**, on the server:

```sh
(
  umask 077
  docker compose exec -T postgres pg_dump -U agentes -Fc agentes > agentes-$(date +%F).dump
  docker compose run --rm --no-deps -T --entrypoint tar agentes czf - -C /data/files . > files-$(date +%F).tar.gz
)
```

The `umask` makes both files readable by you alone: they hold every message and file. The dump is
consistent while the app runs. Schedule both and copy the results off the server (in a crontab,
start the line with `cd /path/to/compose/dir && umask 077;` and write `\%F`).

**Restore** with the app stopped, so nothing writes in between, into an emptied database: tables that
a newer version added aren't in an older dump and would keep it from replacing the rest. A dump in
the bucket comes down to the server first, under a name from `list`. An encrypted one (`.dump.age`)
is decrypted with the private key, which the server doesn't have:

```sh
(umask 077 && docker compose run --rm -T backup fetch agentes-20261020-030000.dump.age > agentes-2026-10-20.dump.age)
age -d -i key.txt agentes-2026-10-20.dump.age > agentes-2026-10-20.dump
```

A dump without `.age` is ready as it comes down:

```sh
(umask 077 && docker compose run --rm -T backup fetch agentes-20261020-030000.dump > agentes-2026-10-20.dump)
```

Then:

```sh
docker compose stop agentes
docker compose exec -T postgres dropdb -U agentes --force agentes
docker compose exec -T postgres createdb -U agentes agentes
docker compose exec -T postgres pg_restore -U agentes -d agentes --exit-on-error < agentes-2026-10-20.dump
docker compose run --rm --no-deps -T --entrypoint tar agentes xzf - -C /data/files < files-2026-10-20.tar.gz
```

Only when both restores finish without an error, start the app:

```sh
docker compose start agentes
```

On a new server: the compose file and the old `.env`, `docker compose up -d --wait postgres`, the
restore commands above (with the old `.env`, `list` and `fetch` reach the bucket from there too), then
`docker compose up -d`. Restore into the version that took the dump or a newer one.

On Tailscale, the new server needs a key of its own: its login stays in the old server's
`tailscale-state` volume. On https://console.tailscale.com/admin/machines, remove the old server
(its **⋯** menu, **Remove**) so the new one gets the same name, then run the setup in the restored
directory instead of the last `docker compose up -d`. It asks for an auth key (or takes
`--tailscale-key`) and writes `PUBLIC_URL` again if the name changed.

</details>

<details>
<summary><b>Troubleshooting</b></summary>

**"Invalid origin" when signing in, or `bad_origin` ("Cross-origin request refused") when saving.**
`PUBLIC_URL` differs from the address in the browser: scheme, host and port must all match. Fix it in
`.env` and run `docker compose up -d`. In production the log warns at every start while `PUBLIC_URL`
is still `http://localhost:3000`. On Tailscale, open the `ts.net` address the setup printed, not the
server's short name or its `100.x` address.

**The address doesn't open on a device in the tailnet.** Tailscale must be connected on that device,
signed in to the same tailnet. On the server, `docker compose ps` shows `tailscale` as `healthy`, and
`docker compose exec -T tailscale tailscale serve status` lists the address. If your tailnet policy
file limits who reaches what, let that person reach the server on port 443. The setup's checks and
their fixes are in For AI agents, above.

**Messages don't appear live, and the browser's WebSocket closes with code 1006.** A proxy in front
doesn't pass the upgrade. It needs the `Upgrade` and `Connection` headers for `/api/ws` (and
`/api/machines/connect` for computers; `/api/desktop`, `/api/terminal` and `/api/machines/stream`
for the agents' desktops and terminals), HTTP/1.1 to the app, and a read timeout of at least 60 s
(see the nginx section). A 403 "Cross-origin WebSocket refused" is the `PUBLIC_URL` mismatch above.

**An agent's desktop or terminal "isn't available on this computer".** Run `agentes-runner status` on
that computer: its `Desktops` and `Terminal` lines say what is missing (the runner on Bun 1.3.5 or
newer, the packages, or the switch), as in Agent computers above.

**An agent says "Google Chrome isn't installed on this computer".** Install Google Chrome there
(google.com/chrome), or Chromium on Linux on ARM (as the message says); on a computer installed with
`--system`, run that same install command again.
The next request works, no restart needed. "Google Chrome didn't start" names the system libraries it
lacks when that is why, and the runner's log keeps what Chrome printed. Each of these is also sent to
your error reports when `SENTRY_DSN` is set.

**`extension "vector" is not available` at the first start.** The database is a Postgres without
pgvector. Use the compose file's `pgvector/pgvector` image; on a database of your own, install
pgvector for its Postgres version (15 or newer).

**`refusing to migrate: the database's migrations don't match this build`, then the app exits.** The
`reason` in that log line says which case. "It was migrated by a newer version": the image is older
than the database, after a rollback; run that version or a newer one, or restore the dump taken
before the upgrade. "Migration … was changed after it was applied": the image was built from edited
migrations, and committed migrations never change.

**`Invalid configuration`, then restarts.** A required value is missing or malformed in `.env`; the
log lists each one.

**Emails don't arrive.** At every start the log line `transactional email` names the sender in use.
`log` means none is configured, and each email is only written to the log. With `smtp` or
`millionsend`, check that the domain of `EMAIL_FROM` is verified with your provider.

**"This address points to an internal network".** Connectors, databases, mailboxes and an
organization's own bucket must be reachable at public addresses: private, loopback and link-local
addresses are refused, so nobody can turn the server against its own network. Reach internal services
through a connected computer instead.

</details>
