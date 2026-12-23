# Deploying Dagawie Intelligence on a UWSE subdomain

The site is a static single-page app (Vite + React). The backend is the
Supabase project `sfgyzifgdpdltjnlzqbs`, plus the satellite analysis service.
It will be served at **https://dagawie.uwse.edu.gh**.

## Option A: keep Vercel, add the subdomain (recommended)

Vercel already builds `main` from GitHub, so only DNS and two settings change.

1. **Vercel**: Project `dagawie-intelligence` → Settings → Domains → Add
   `dagawie.uwse.edu.gh`. Vercel shows the DNS record to create.
2. **UWSE DNS** (whoever manages the uwse zone): add
   `dagawie  CNAME  cname.vercel-dns.com.`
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

DagaWitness calls the Supabase function `analyze-satellite`, which forwards to
the service set in the Supabase secret `DAGAWIE_ANALYSIS_SERVICE_URL`. Today
that is a GitHub Codespace that **shuts down after 4 hours idle**. While it is
down, satellite comparisons fail; the rest of the portal keeps working. Wake it
before a demo with:

```
powershell -ExecutionPolicy Bypass -File services/satellite-api/start-satellite-service.ps1
```

For an always-on public deployment, run `services/satellite-api` (it ships a
Dockerfile) on a server that stays up, such as a UWSE machine, and point
`DAGAWIE_ANALYSIS_SERVICE_URL` at it.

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
