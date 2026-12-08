# Deploying quick-page

Production layout:

```
visitor ──► Cloudflare ──┬─► Tunnel ──► cloudflared ──► app:3000 (VPS, Docker)   levrallc.com, www.levrallc.com
                         └─► Worker (pages.levrallc.com) ──► R2 + KV
VPS (Docker Compose): postgres, migrate (runs once per deploy), app, cloudflared
```

The VPS publishes **no ports**. All web traffic arrives through the Cloudflare Tunnel, which is
why the app can trust Cloudflare's `cf-connecting-ip` header for rate limiting. Never add `ports:`
to the `app` service.

## 1. Cloudflare: Worker, R2, KV (once)

From `apps/worker`, logged in with `npx wrangler login`:

```sh
npx wrangler r2 bucket create quick-page-sites
npx wrangler kv namespace create PAGES          # copy the printed id into wrangler.jsonc → kv_namespaces[0].id
openssl rand -hex 32                            # run twice: one value for each secret below
npx wrangler secret put INTERNAL_API_SECRET
npx wrangler secret put PAGE_SIGNING_SECRET
pnpm deploy                                     # deploys and attaches pages.levrallc.com
```

Then, in the Cloudflare dashboard for `levrallc.com`:

- **Rate limiting** (Security → WAF → Rate limiting rules): limit `POST` requests to URI path
  starting with `/_qp/unlock/` on host `pages.levrallc.com`, for example 10 requests per 10 seconds
  per IP, then block. Page passwords use a fast keyed hash, so this rule is what slows down
  guessing.
- **SSL/TLS mode**: Full (strict).

## 2. Cloudflare Tunnel (once)

Zero Trust → Networks → Tunnels → **Create a tunnel** (type _Cloudflared_), name it `quick-page`.

- Copy the **token** from the install command (the long value after `--token`). It goes in
  `TUNNEL_TOKEN`.
- **Public hostnames**:
  - `levrallc.com` → Service `HTTP` → `app:3000`
  - `www.levrallc.com` → Service `HTTP` → `app:3000` (the app redirects it to the apex)

The tunnel creates the DNS records itself. Remove any older `A` or `CNAME` records for these names.

## 3. Third-party services (once)

- **Brevo**: add `levrallc.com` as a sender domain and publish the SPF/DKIM records Brevo shows (in
  Cloudflare DNS). Create an API key (SMTP & API → API keys). The sender in `EMAIL_FROM` must use
  that domain.
- **Google OAuth** (Google Cloud Console → Credentials → OAuth client, type _Web application_):
  authorised redirect URI `https://levrallc.com/api/auth/callback/google`.
- **Turnstile** (Cloudflare dashboard → Turnstile → Add widget): hostname `levrallc.com`, mode
  _Managed_. Gives `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.

## 4. VPS (once)

Requirements: Docker Engine with the Compose plugin, and `git`. No inbound ports beyond SSH.

```sh
git clone https://github.com/dingzhanjun/quick-pages.git quick-page && cd quick-page
cp .env.production.example .env.production   # fill in every value; chmod 600 .env.production
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml logs -f app   # expect "[jobs] workers started"
```

`INTERNAL_API_SECRET` and `PAGE_SIGNING_SECRET` must match the Worker secrets from step 1.

Then sign up on https://levrallc.com with your own email, confirm it, and make yourself admin:

```sh
docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U quickpage -c "update \"user\" set is_admin = true where email = 'you@example.com'"
```

## 5. Updating

```sh
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

Migrations run automatically (the `migrate` service) before the new app container starts. For Worker
changes, run `pnpm deploy` in `apps/worker`.

## 6. Backups

The database is the source of truth (files live in R2). A nightly dump, kept for 14 days, via
crontab (`crontab -e` on the VPS):

```
30 2 * * * cd ~/quick-page && mkdir -p backups && docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U quickpage quickpage | gzip > backups/quickpage-$(date +\%F).sql.gz && find backups -name '*.sql.gz' -mtime +14 -delete
```

Copy `backups/` off the server regularly (for example to a separate R2 bucket or another machine).
A backup on the same disk doesn't protect against losing the VPS.

## Checklist before going public

- [ ] `https://levrallc.com/api/health` returns `{"ok":true}`
- [ ] Sign-up email arrives (Brevo) and the link confirms the account
- [ ] Google sign-in works
- [ ] Upload → admin email → approve → page live at `https://pages.levrallc.com/<slug>/`
- [ ] "Report page" link on a live page opens the report form
- [ ] Password-protected page: wrong passwords are blocked after the rate limit kicks in
- [ ] `http://<vps-ip>` (direct) does not answer: no published ports
