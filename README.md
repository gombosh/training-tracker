# Training tracker

Live at https://training.gombosh.com

- `public/index.html`: the site. For a new version, replace only this file.
- `public/storage.js`: loads and saves the data through the API
- `gemini-prompt.txt`: rules to paste into a new Gemini chat, together with the current `index.html`
- `worker/`: a Cloudflare Worker that serves `public/` and the API, with a D1 database called `training-tracker`

Cloudflare deploys everything when `main` changes. Its root directory setting is `worker`.

The API needs a secret called `PASSCODE` with at least 16 characters, set in the Cloudflare dashboard. Never commit it. Until it is set, every request is refused.

## Recover older data

The last 500 saves are kept. In the Cloudflare dashboard, open the D1 database's console and list them:

```sql
SELECT rev, saved_at, data FROM saves ORDER BY rev DESC LIMIT 20;
```

Restore one (here, version 12) by adding it again as the newest:

```sql
INSERT INTO saves (rev, data) SELECT (SELECT MAX(rev) FROM saves) + 1, data FROM saves WHERE rev = 12;
```
