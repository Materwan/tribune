# Security policy

## Supported versions

Only the latest release gets security fixes. Upgrade before reporting, in case the problem is already fixed.

## Report a vulnerability

Report it privately with [GitHub’s form](https://github.com/Materwan/tribune/security/advisories/new). Do not open a public issue.

Include the version or commit, the steps to reproduce, and what an attacker could do. Never include a real API key or someone else’s debates. Test only on an instance you run.

Tribune is maintained by one person in their free time, so there is no guaranteed response time.

For a problem with one instance, such as its content or the data it holds about you, contact the person who runs it.

## What counts

For example:

- reading, changing or deleting another browser’s debates;
- getting a user’s AI or Brave key, or finding one in the database, the logs or a response;
- running code in a page, for example through an AI reply, a source or a debate;
- reading files of the server, or making it contact addresses it should not;
- getting around the limits in a way that blocks other users.

## Known limits

These are design choices, described in the [README](README.md#data-costs-and-limitations):

- There is no login: anyone who can reach an instance can use it.
- Debates are stored unencrypted, and whoever runs the server can read them.
- Keys stay in a cookie in the user’s browser and go through the server with each request. Use an instance only if you trust the person who runs it.
- Browsers send these cookies to every service on the same hostname, whatever its port. Give Tribune its own hostname, as the [Funnel guide](README.md#public-access-with-tailscale-funnel) does.
- The AI can be wrong, or influenced by a debate or a search result. Report it only if it breaks one of the protections above.

If you think a key was exposed, revoke it at the provider first.
