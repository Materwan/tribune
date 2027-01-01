# Repository Guidelines

## Project Structure

- `server.mjs` serves HTTP requests, gives each browser a private history, and stores debates in SQLite. Register new public assets in its `files` map.
- `ai.mjs` handles the AI providers, model discovery, debate prompts, reviews, and fact-checking with Brave Search or SearXNG.
- `public/` contains the browser interface. Edit `index.html` for markup, `style.css` for layout, `app.js` for interactions, and `art.js` for SVG illustrations.
- `README.md` covers setup and deployment. `TODO.md` describes the original design and future ideas.

## Local Development

Use Node.js 22.22 or later. Run commands from the repository root. No package installation or build step is needed.

- On a fresh checkout, run `cp .env.example .env && chmod 600 .env`. No key goes there: each user's keys come from the browser. Set `PROVIDER_URL` only to offer your own provider.
- Run `node server.mjs` and open <http://127.0.0.1:8768>.
- Use `DB=:memory: node server.mjs` for a disposable database. Live requests still consume provider quotas.

## Coding Style

Use JavaScript ES modules, camelCase identifiers, single quotes, and no trailing semicolons. Match nearby indentation, typically two spaces on the server and one in browser modules. No formatter or linter is configured.

Write documentation in English. The application has two languages, French (default) and English. Prompts, data labels sent to models and replies follow the debate's `lang`; error messages follow the request's `lang`. Add every new user-facing string in both. Provider calls stay on the server; keys come from the browser's cookie and are never stored or logged.

## Testing

Check JavaScript syntax before submitting changes.

```sh
for file in *.mjs public/*.js; do node --check "$file" || exit 1; done
```

There is no automated suite or coverage threshold. For new automated tests, prefer Node’s built-in test runner, name files `test/*.test.mjs`, and run `node --test`.

Manually start a debate, reply, run `/vérifie` and `/bilan`, then resume it from **Historique**. Check UI changes at desktop and mobile widths.

## Releases

Before tagging a new version, update `CHANGELOG.md` with the version, release date, and notable changes since the previous tag.

## Commits and Pull Requests

The initial commit uses an imperative English subject. Follow that pattern, for example `Handle missing Brave Search results`.

Describe the change, link relevant issues, and list checks performed. Include screenshots for visual changes. Keep `.env`, SQLite databases, and the machine-specific `tribune.service` out of commits.
