# Tribune

Tribune is a political debate game in French or English. You choose the topic and the position the AI must defend. It opens with a thesis, three arguments, and the values behind them. Your goal is to test the argument, question its assumptions, and spot weaknesses in your own reasoning.

For example, ask the AI to defend lowering the voting age to 16. Then ask why voting rights should come before legal adulthood. You can check factual claims as you go or pause for a review of both sides.

## Quick start

Use Node.js 22.22 or later. Each user brings their own API key for one of these providers: [OpenCode Go](https://opencode.ai/go), [OpenAI](https://platform.openai.com/api-keys), [Mistral](https://console.mistral.ai/api-keys), [OpenRouter](https://openrouter.ai/keys), [Groq](https://console.groq.com/keys), or [DeepSeek](https://platform.deepseek.com/api_keys). Live fact-checking needs a search source: the user's own [Brave Search API](https://brave.com/search/api/) key, or a SearXNG instance hosted by whoever runs Tribune. Without either, debates and `/bilan` still work. There are no npm dependencies to install.

```sh
git clone https://github.com/Materwan/tribune.git
cd tribune
cp .env.example .env
chmod 600 .env
```

No key goes in `.env`: each user enters theirs on the site. To offer one more provider with an OpenAI-compatible API, such as a local model, set `PROVIDER_URL` to its base URL (for example `http://127.0.0.1:11434/v1`) and optionally `PROVIDER_NAME` (default `Local`), in `.env` or the environment. Its key is optional.

To let users check facts without a Brave key, set `SEARXNG_URL` to the base URL of your SearXNG instance (for example `http://127.0.0.1:8888`), in `.env` or the environment. The instance must have its JSON output format enabled. A user who has saved a Brave key always uses Brave, with no fallback to SearXNG if it fails. Start the server.

```sh
node server.mjs
```

Open [http://127.0.0.1:8768](http://127.0.0.1:8768). The default setup accepts connections only from your computer. Set the `PORT` environment variable to use another port.

## How to play

The header button (**EN** / **FR**) switches the interface between French and English. A first visit follows the browser: French if it is set to French, English otherwise. The choice is remembered in the browser. A new debate takes the interface language and keeps it for replies, the observer, checks, and reviews. The names below are the French ones.

1. Add your key with the key button in the header: choose your provider, paste its key and, for fact-checking, your Brave Search key (optional if the server has SearXNG).
2. Enter a topic and the position you want the AI to defend, or select a suggested topic and edit the prefilled fields.
3. Choose a model from your provider and click **Lancer le débat** (**Start the debate** in English). You can switch models during the discussion.
4. Respond in the debate’s language. On desktop, press **Enter** to send or **Shift + Enter** to insert a line break.
5. Open **Observateur** to ask for information, sources, or help with the debate. On narrow screens the panel takes the place of the debate until you close it.
6. Open **Historique** to resume the debate and its observer conversation in the same browser. Each browser has its own history.

| Command | Button | What it does |
| --- | --- | --- |
| `/vérifie` or `/check` | **Vérifier** | Checks up to one factual claim from each side of the latest exchange and shows supporting excerpts when available. |
| `/bilan` or `/review` | **Bilan** | Reviews both sides’ strongest arguments, weaknesses, and possible fallacies, then flags claims worth checking. With a Brave key or SearXNG, first checks up to two important unchecked claims from each side of the whole debate and reuses earlier verdicts. |

Turn on **Deviner avant de voir** in the observer to train your judgement. Claims checked from then on show only the statement and who made it, until you answer **Vrai**, **Faux**, or **Je ne sais pas**. The verdict, reason, and sources then appear next to your answer. Answers are saved with the debate, and claims you have not answered stay hidden, even after reopening it or turning the option off. Their verdicts are not sent to the models used by `/bilan` and the observer. The setting is remembered in the browser.

Debate and observer replies appear as they are generated. The observer shows when it searches the web and links to cited results. Its messages, fact-checks, and reviews are stored with the debate in a separate conversation.

## Fact-checking without a Brave key

Host [SearXNG](https://docs.searxng.org/), a free search engine that queries public ones, to offer fact-checking to users who have no Brave Search key. From the repository root, with Docker (or Podman, by replacing `docker`):

```sh
docker run -d --name searxng --restart always -p 127.0.0.1:8888:8080 -e SEARXNG_SECRET="$(openssl rand -hex 32)" -v "$PWD/searxng:/etc/searxng:ro" docker.io/searxng/searxng:latest
```

Check that it answers in JSON, which [the settings file](searxng/settings.yml) enables.

```sh
curl -s 'http://127.0.0.1:8888/search?q=test&format=json' | head -c 200
```

Add `SEARXNG_URL=http://127.0.0.1:8888` to `.env`. Keep SearXNG reachable from this computer only: it has no rate limit of its own. Public engines sometimes refuse its searches for a while. Tribune then reports that the server’s search is unavailable.

## Private access with Tailscale

The optional systemd user service assumes a Linux server connected to Tailscale, a checkout at `~/tribune`, and Node.js and Tailscale installed in `/usr/bin`. Adjust the paths if needed.

```sh
tailscale status --json | grep -o '"DNSName": *"[^"]*"' | head -1
cp tribune.service.example tribune.service
```

The first command prints the server’s MagicDNS name, such as `"DNSName": "server.tailnet-name.ts.net."`. Use it without the trailing dot. MagicDNS must be enabled in your tailnet. Tribune resolves the name to the server’s Tailscale IPv4 address at startup.

Create a certificate for that name. It requires HTTPS certificates enabled in your tailnet (DNS and HTTPS settings in the admin console). The files go in `~/.config/tribune`, outside the repository. Run this once as root, or run `sudo tailscale set --operator=$USER` once and drop `sudo`.

```sh
mkdir -p ~/.config/tribune && chmod 700 ~/.config/tribune
sudo tailscale cert --cert-file ~/.config/tribune/cert.pem --key-file ~/.config/tribune/key.pem server.tailnet-name.ts.net
sudo chown "$USER" ~/.config/tribune/key.pem
```

Certificates expire after about 90 days. Run the same command again to renew, then restart the service.

In `tribune.service`, replace `YOUR_TAILSCALE_HOSTNAME` on the `Environment` line with the server’s MagicDNS name, such as `server.tailnet-name.ts.net`.

```sh
systemctl --user enable --now "$PWD/tribune.service"
systemctl --user status tribune
```

Open `https://<server-tailscale-name>:8768` from another device on your tailnet. Your tailnet rules must allow traffic to port 8768. To keep the service running after logout, enable lingering with `loginctl enable-linger "$USER"`.

Tribune serves HTTPS with the Tailscale certificate when `TLS_CERT` and `TLS_KEY` are set, as the service file does; without them it serves plain HTTP for local development.

There is no login and no account check: anyone who can reach the port can use Tribune, with their own keys, and your server, including the provider set by `PROVIDER_URL`. Your tailnet access rules decide who can connect.

Each browser is identified by a cookie that lasts 30 days from its last use. The cookie is `Secure`, so plain HTTP only works on the computer running Tribune, at `http://127.0.0.1:8768`.

When a proxy serves the site under another address, set `PUBLIC_URL` to the address visitors open, such as `https://server.tailnet-name.ts.net`. Tribune then accepts only that host and origin.

## Public access with Tailscale Funnel

[Funnel](https://tailscale.com/kb/1223/funnel) opens Tribune to anyone on the internet, without a Tailscale account. Read [Data, costs, and limitations](#data-costs-and-limitations) first: you will store strangers’ debates. Expect automated scans within minutes of publishing.

Give Tribune its own Tailscale device, in a container. It gets its own address, such as `https://tribune.tailnet-name.ts.net`, and the server’s other services keep theirs. Above all, browsers send Tribune’s cookies, users’ keys included, to every service on the same hostname, whatever its port: with its own hostname, only Tribune receives them.

1. Start the device with Docker, then open the link it prints to add it to your tailnet.

   ```sh
   docker run -d --name tribune-tailscale --restart always --network host -v tribune-tailscale:/var/lib/tailscale --entrypoint tailscaled docker.io/tailscale/tailscale:stable --tun=userspace-networking --statedir=/var/lib/tailscale --socket=/var/run/tailscale/tailscaled.sock
   docker exec tribune-tailscale tailscale up --hostname=tribune
   ```

2. In the Tailscale admin console, note the device’s full name and disable its key expiry, otherwise the site goes offline when the key expires. HTTPS certificates must be enabled, and your tailnet policy must allow Funnel for the device.

3. Set up the service as in the previous section, without the certificate. In `tribune.service`, replace the `Environment` line with the address visitors will open. Tribune then listens on `127.0.0.1` only, and Funnel handles HTTPS.

   ```ini
   Environment=PUBLIC_URL=https://tribune.tailnet-name.ts.net
   ```

4. Start the service, then publish it.

   ```sh
   docker exec tribune-tailscale tailscale funnel --bg --https=443 http://127.0.0.1:8768
   ```

Open the address from a device outside your tailnet, such as a phone on mobile data. Public DNS can take several minutes to know a new name. The same address also works inside your tailnet. To close both:

```sh
docker exec tribune-tailscale tailscale funnel --https=443 off
```

## Data, costs, and limitations

- **Private history.** Tribune stores debates and source excerpts in an unencrypted SQLite database, `tribune.db` by default. Set the `DB` environment variable to change its location. Each browser can read and delete only its own debates; clearing its cookies loses access to them. There is no sharing between devices. Whoever runs the server can read the database.
- **Retention.** A debate with no reply or guess for 30 days is permanently deleted, at startup and then every hour. Opening it to read it does not count. Upgrading deletes older debates at the first start.
- **Limits.** Per browser: 30 saved debates, 60 AI requests an hour, one at a time. Whole server: 2,000 debates, 10 AI requests at once. Per IP address (per /64 in IPv6): 120 AI requests and 120 model lists an hour, 3 AI requests at once; addresses are kept in memory only, never saved or logged. An AI request starts a debate, replies, or uses the observer, `/vérifie` or `/bilan`. The values are fixed in the code. The IP address is read from `X-Forwarded-For` only when `PUBLIC_URL` is set and the proxy runs on the same machine and connects through `127.0.0.1`; otherwise all visitors behind a proxy share one address's limits.
- **Other people's data.** If others use your instance, you store their political opinions, which the GDPR treats as sensitive data, and you are responsible for it. The app shows users what is kept and for how long, which does not by itself make your instance compliant.
- **Upgrading from v0.3.0 or earlier** permanently deletes all saved debates at the first start, without a backup.
- **External services.** The AI provider each user picks processes their debate and observer messages. Queries for fact-checks and observer research go to Brave Search with the user's key, or otherwise to the server's SearXNG, which forwards them to public search engines. A single check can use three model calls and four searches; a review with checks can use six model calls and eight searches.
- **Evidence.** The checker evaluates each claim separately using web search excerpts, from Brave Search or SearXNG. SearXNG extracts are shorter, so **Introuvable** is more likely with it. It searches for both support and refutation, and labels each source as official, fact-checking service, or other. **Confirmé** and **Faux** require an official or fact-checking source, otherwise the verdict becomes **Introuvable**. English debates search in English and also accept as official any `.gov` or `.gov.uk` domain and `parliament.uk`, and as fact-checking services Full Fact, FactCheck.org, PolitiFact, Reuters Fact Check, AP Fact Check, AFP Fact Check and BBC Verify. It does not read full pages. Open the linked sources to check dates and context. **Introuvable** means the checker found insufficient evidence to reach a verdict.
- **Models.** The list comes from the user's provider, filtered to text chat models, and is cached for an hour. For OpenCode Go, models flagged as using data for training are left out. OpenRouter requests refuse providers that collect data.
- **Credentials.** Each user's AI and Brave keys are kept in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie in their browser, for 30 days from the last visit, and sent with each request. The server never stores or logs them; it calls the providers itself. The key cookie is also sent to any other service on the same hostname, whatever its port, so don't put untrusted services there.

See [the original design notes](TODO.md) for the reasoning behind the game and ideas for future versions.

## Security and licence

Report vulnerabilities privately, as the [security policy](SECURITY.md) explains. Tribune is available under the [MIT licence](LICENSE.md).
