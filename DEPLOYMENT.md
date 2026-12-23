# Deploying Dagawie Intelligence on a UWSE subdomain

The site is a static single-page app (Vite + React). The backend is the
Supabase project `sfgyzifgdpdltjnlzqbs`, plus the satellite analysis service.
It will be served at **https://dagawie.uwse.edu.gh**.

## Option A: keep Vercel, add the subdomain (recommended)

Vercel already builds `main` from GitHub, so only DNS and two settings change.

1. **Vercel**: done. `dagawie.uwse.edu.gh` is attached to the project
   `dagawie-intelligence`.
2. **UWSE DNS**: `uwse.edu.gh` is served by Hostinger's nameservers
   (`ns1/ns2.dns-parking.com`). In that DNS zone, add:

   | Type | Name | Target | TTL |
   |---|---|---|---|
   | CNAME | `dagawie` | `5f66c83103aa6131.vercel-dns-017.com` | default |

   Delete any existing A, AAAA or CNAME record named `dagawie` first. A
   wildcard `*` record can stay, because a specific record overrides it.
   Vercel issues the HTTPS certificate once the record resolves, usually
   within minutes.
3. **Supabase Auth**: Dashboard → Authentication → URL Configuration.
   - Site URL: `https://dagawie.uwse.edu.gh`
   - Redirect URLs: add `https://dagawie.uwse.edu.gh/**`. Keep the Vercel URL
     as well while both are in use.

   Without this step, sign-up confirmation, magic-link and password-reset emails
   send people back to the old domain.
4. If Google sign-in is turned on (`VITE_ENABLE_GOOGLE_AUTH=true`), add the new
   origin to the Google OAuth client's authorised JavaScript origins.

## Option B: host the built files on a UWSE web server

1. Build with the production environment variables set (see `.env.example`):
   ```
   npm ci
   npm run build
   ```
2. Upload the contents of `dist/` to the subdomain's web root.
   - **Apache**: `dist/.htaccess` is included. It sends client routes such as
     `/dagawitness` to `index.html` and sets cache headers. `mod_rewrite` must
     be enabled and `AllowOverride All` allowed for the folder.
   - **nginx**: add
     ```
     location / { try_files $uri $uri/ /index.html; }
     location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }
     ```
3. Serve over HTTPS, then do step 3 of Option A (Supabase Auth URLs).

## Satellite analysis service

DagaWitness calls the Supabase function `analyze-satellite`, which forwards each
request to the satellite service. The service runs on Vercel as the project
**`dagawie-satellite-api`** (https://dagawie-satellite-api.vercel.app). It is
deployed from the `dagawie-satellite-api` GitHub repository; a push to `main`
redeploys it. On the free Hobby plan it starts in about a second when idle and
never sleeps. A 49 km² comparison takes about 9 s.

Supabase function secrets that control it:

| Secret | Value |
|---|---|
| `DAGAWIE_ANALYSIS_SERVICE_URL` | `https://dagawie-satellite-api.vercel.app,https://literate-goldfish-q7g7q9xqq6r29wvg-8080.app.github.dev`. Services are tried in order; the GitHub Codespace is a backup, used only if Vercel is unreachable or errors. |
| `DAGAWIE_ANALYSIS_SERVICE_KEY` | The shared key. It must equal `DAGAWIE_ANALYSIS_API_KEY` in the Vercel project's environment variables. |
| `DAGAWIE_DAILY_ANALYSIS_LIMIT` | Optional. Successful analyses each user may run in 24 hours (default 20; `0` turns the limit off). |

**Free allowance.** Vercel Hobby includes 4 CPU-hours of function time a month.
If that runs out, Vercel pauses functions for 30 days. Check usage in the Vercel
dashboard under the project's Usage tab, and lower the daily limit if it climbs.

The Codespace backup still sleeps after 4 hours idle. To wake it, run
`powershell -ExecutionPolicy Bypass -File services/satellite-api/start-satellite-service.ps1`.
The service also ships a Dockerfile, so it can run on a UWSE server later; add
that server's URL to the list above.

## Team photos

The landing page loads:

- `public/team/amos-kabo-bah.jpg`
- `public/team/malex-abazaami.jpg`

To replace one, overwrite the file. If a file is missing, a monogram shows in
its place. Use portrait photos around 1200×1500 px (4:5). The site shows them in greyscale and turns them to
colour on hover. To change names, roles or bios, edit `TEAM` in
`src/pages/Home.tsx`.

## Checklist after going live

- [ ] `https://dagawie.uwse.edu.gh/` shows the landing page.
- [ ] Loading `/dagawitness` directly does not give a 404.
- [ ] Sign up with a new email and land in the portal.
- [ ] A password-reset email links back to the new domain.
- [ ] Wake the satellite service and run one DagaWitness comparison.
