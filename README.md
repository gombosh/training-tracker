# Training tracker

Live at https://training.gombosh.com

- `public/index.html`: the original site. It is live only until the first upload from `/manage`; after that, changing it here does not change the live site.
- `public/manage/index.html`: the page manager at https://training.gombosh.com/manage. Upload, preview, publish and restore versions of the site's page. It can't change itself, `storage.js` or the Worker.
- `public/storage.js`: loads and saves the data through the API, and adds the link to `/manage` at the bottom of the page
- `public/gemini-prompt.txt`: rules to give a new Gemini chat, together with the current page. Both can be downloaded from `/manage`
- `worker/`: a Cloudflare Worker that serves `public/` and the API, with a D1 database called `training-tracker`

Cloudflare deploys everything when `main` changes. Its root directory setting is `worker`.

The API needs a secret called `PASSCODE` with at least 16 characters, set in the Cloudflare dashboard. Never commit it. Until it is set, every request is refused.

Uploaded pages are in the `pages` table (the newest row is live, the last 100 are kept). `/manage` uses the same passcode as the site. Create the table before deploying: `npx wrangler d1 migrations apply training-tracker --remote`, or run `worker/migrations/0002_pages.sql` in the D1 console.

A save that would wipe data is refused (`worker/src/guard.js`): a missing field, a big drop in points, lost journal days, or much smaller data. To wipe data on purpose, add a row to `saves` in the D1 console.

## Recover older data

The last 500 saves are kept. In the Cloudflare dashboard, open the D1 database's console and list them:

```sql
SELECT rev, saved_at, data FROM saves ORDER BY rev DESC LIMIT 20;
```

Restore one (here, version 12) by adding it again as the newest:

```sql
INSERT INTO saves (rev, data) SELECT (SELECT MAX(rev) FROM saves) + 1, data FROM saves WHERE rev = 12;
```
