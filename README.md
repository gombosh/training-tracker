# Training tracker

- `index.html`: the site. For a new version, replace only this file.
- `storage.js`: loads and saves the data through the API
- `gemini-prompt.txt`: rules to paste into a new Gemini chat, together with the current `index.html`
- `worker/`: the API, a Cloudflare Worker with a D1 database called `training-tracker`

GitHub Pages serves the site from `main`. Cloudflare deploys `worker/` when `main` changes.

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
