# Tribune

Tribune is a political debate game in French or English. You choose the topic and the position the AI must defend. It opens with a thesis, three arguments, and the values behind them. Your goal is to test the argument, question its assumptions, and spot weaknesses in your own reasoning.

For example, ask the AI to defend lowering the voting age to 16. Then ask why voting rights should come before legal adulthood. You can check factual claims as you go or pause for a review of both sides.

## Quick start

Use Node.js 22.22 or later and an [OpenCode Go](https://opencode.ai/go) API key. Live fact-checking also requires a [Brave Search API](https://brave.com/search/api/) key. There are no npm dependencies to install.

```sh
git clone https://github.com/Materwan/political-llm.git
cd political-llm
cp .env.example .env
chmod 600 .env
```

Set `OPENCODE_API_KEY` in `.env`. Add `BRAVE_API_KEY` to enable fact-checking. Start the server.

```sh
node server.mjs
```

Open [http://127.0.0.1:8768](http://127.0.0.1:8768). The default setup accepts connections only from your computer. Set the `PORT` environment variable to use another port.

## How to play

The header button (**EN** / **FR**) switches the interface between French and English. A first visit follows the browser: French if it is set to French, English otherwise. The choice is remembered in the browser. A new debate takes the interface language and keeps it for replies, the observer, checks, and reviews. The names below are the French ones.

1. Enter a topic and the position you want the AI to defend, or select a suggested topic and edit the prefilled fields.
2. Choose an OpenCode Go model and click **Lancer le débat** (**Start the debate** in English). You can switch models during the discussion.
3. Respond in the debate’s language. On desktop, press **Enter** to send or **Shift + Enter** to insert a line break.
4. Open **Observateur** to ask for information, sources, or help with the debate. On narrow screens the panel takes the place of the debate until you close it.
5. Open **Historique** to resume the debate and its observer conversation from any authorized device.

| Command | Button | What it does |
| --- | --- | --- |
| `/vérifie` or `/check` | **Vérifier** | Checks up to one factual claim from each side of the latest exchange and shows supporting excerpts when available. |
| `/bilan` or `/review` | **Bilan** | Reviews both sides’ strongest arguments, weaknesses, and possible fallacies, then flags claims worth checking. With a Brave key, first checks up to two important unchecked claims from each side of the whole debate and reuses earlier verdicts. |

Turn on **Deviner avant de voir** in the observer to train your judgement. Claims checked from then on show only the statement and who made it, until you answer **Vrai**, **Faux**, or **Je ne sais pas**. The verdict, reason, and sources then appear next to your answer. Answers are saved with the debate, and claims you have not answered stay hidden, even after reopening it or turning the option off. Their verdicts are not sent to the models used by `/bilan` and the observer. The setting is remembered in the browser.

Debate and observer replies appear as they are generated. The observer shows when it calls Brave Search and links to cited results. Its messages, fact-checks, and reviews are stored with the debate in a separate conversation.

## Private access with Tailscale

The optional systemd user service assumes a Linux server connected to Tailscale, a checkout at `~/political-llm`, and Node.js and Tailscale installed in `/usr/bin`. Adjust the paths if needed.

```sh
tailscale status --json | grep -o '"DNSName": *"[^"]*"' | head -1
tailscale whois --json "$(tailscale ip -4)"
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

Edit the `Environment` line in `tribune.service`.

| Placeholder | Value |
| --- | --- |
| `YOUR_TAILSCALE_HOSTNAME` | The server’s MagicDNS name, such as `server.tailnet-name.ts.net` |
| `YOUR_TAILSCALE_USER_ID` | The numeric `Node.User` value for the account allowed to access Tribune |

If the server is tagged, run `tailscale whois --json` with the Tailscale IP of a personal device belonging to the intended account to find its user ID.

```sh
systemctl --user enable --now "$PWD/tribune.service"
systemctl --user status tribune
```

Open `https://<server-tailscale-name>:8768` from another device on that account. Your tailnet rules must allow traffic to port 8768. To keep the service running after logout, enable lingering with `loginctl enable-linger "$USER"`.

Tribune serves HTTPS with the Tailscale certificate when `TLS_CERT` and `TLS_KEY` are set, as the service file does; without them it serves plain HTTP for local development. It allows requests from the server’s own address and checks other clients with `tailscale whois`. There is no separate application login. Keep the service private. A reverse proxy can change the client address Tribune sees and undermine this check.

## Data, costs, and limitations

- **Shared history.** Tribune stores debates and source excerpts in an unencrypted SQLite database, `tribune.db` by default. Set the `DB` environment variable to change its location. All authorized devices can read and delete debates.
- **External services.** OpenCode Go processes debate and observer messages. Brave Search receives queries for fact-checks and observer research. A single check can use three model calls and four searches; a review with checks can use six model calls and eight searches.
- **Evidence.** The checker evaluates each claim separately using Brave Search excerpts. It searches for both support and refutation, and labels each source as official, fact-checking service, or other. **Confirmé** and **Faux** require an official or fact-checking source, otherwise the verdict becomes **Introuvable**. English debates search in English and also accept as official any `.gov` or `.gov.uk` domain and `parliament.uk`, and as fact-checking services Full Fact, FactCheck.org, PolitiFact, Reuters Fact Check, AP Fact Check, AFP Fact Check and BBC Verify. It does not read full pages. Open the linked sources to check dates and context. **Introuvable** means the checker found insufficient evidence to reach a verdict.
- **Models.** The server refreshes the Go catalog hourly and lists Chat Completions models that the provider does not flag as using data for training.
- **Credentials.** API keys stay on the server. For OpenCode, Tribune checks the process environment, then `.env`. For Brave, the local `.env` takes precedence over the process environment. Changes to key files take effect on the next request.

See [the original design notes](TODO.md) for the reasoning behind the game and ideas for future versions.
