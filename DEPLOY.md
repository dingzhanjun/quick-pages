# Deploying quick-page

Production layout:

```
visitor ──► Cloudflare ──┬─► Tunnel ──► cloudflared ──┬─► app:3000 (VPS, Docker)   app.levrapage.com
                         │                             └─► web:3000 (VPS, Docker)   levrapage.com, www.levrapage.com
                         └─► Worker (go.levrapage.com) ──► R2 + KV
VPS (Docker Compose): postgres, migrate (runs once per deploy), app, web (intro page), cloudflared
```

The VPS publishes **no ports**. All web traffic arrives through the Cloudflare Tunnel, which is
why the app can trust Cloudflare's `cf-connecting-ip` header for rate limiting. Never add `ports:`
to the `app` or `web` service.

## 1. Cloudflare: Worker, R2, KV (once)

From `apps/worker`, logged in with `npx wrangler login`:

```sh
npx wrangler r2 bucket create quick-page-sites
npx wrangler kv namespace create PAGES          # copy the printed id into wrangler.jsonc → kv_namespaces[0].id
openssl rand -hex 32                            # run twice: one value for each secret below
npx wrangler secret put INTERNAL_API_SECRET
npx wrangler secret put PAGE_SIGNING_SECRET
pnpm deploy                                     # deploys and attaches go.levrapage.com
```

Then, in the Cloudflare dashboard for `levrapage.com`:

- **Rate limiting** (Security → WAF → Rate limiting rules): limit `POST` requests to URI path
  starting with `/_qp/unlock/` on host `go.levrapage.com`, for example 10 requests per 10 seconds
  per IP, then block. Page passwords use a fast keyed hash, so this rule is what slows down
  guessing.
- **SSL/TLS mode**: Full (strict).

## 2. Cloudflare Tunnel (once)

Zero Trust → Networks → Tunnels → **Create a tunnel** (type _Cloudflared_), name it `quick-page`.

- Copy the **token** from the install command (the long value after `--token`). It goes in
  `TUNNEL_TOKEN`.
- **Public hostnames**:
  - `app.levrapage.com` → Service `HTTP` → `app:3000`
  - `levrapage.com` → Service `HTTP` → `web:3000` (intro page, `apps/landing`)
  - `www.levrapage.com` → Service `HTTP` → `web:3000` (redirects to the apex)

The tunnel creates the DNS records itself. Remove any older `A` or `CNAME` records for these names.

## 3. Third-party services (once)

- **Brevo**: add `levrapage.com` as a sender domain and publish the SPF/DKIM records Brevo shows (in
  Cloudflare DNS). Create an API key (SMTP & API → API keys). The sender in `EMAIL_FROM` must use
  that domain.
- **Google OAuth** (Google Cloud Console → Credentials → OAuth client, type _Web application_):
  authorised redirect URI `https://app.levrapage.com/api/auth/callback/google`.
- **Turnstile** (optional bot check, off by default): to turn it on, add a widget in the Cloudflare
  dashboard → Turnstile (hostname `app.levrapage.com`, mode _Managed_) and set `TURNSTILE_SITE_KEY` and
  `TURNSTILE_SECRET_KEY`.

## 4. VPS (once)

Server: Ubuntu, user `admin`, app folder `/home/admin/quick-pages`. The server only needs Docker,
the compose file (copied in by every deploy) and `.env.production`. No source code.

As `admin` on the VPS:

```sh
# Docker Engine + Compose plugin (official convenience script), and let admin run docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker admin            # log out and back in afterwards

```

**Settings live only on the server**, in `~/quick-pages/.env.production` (start from
`.env.production.example`; `chmod 600`). Deploys never touch this file. To change a setting, edit it
on the server and restart the app:

```sh
cd ~/quick-pages && docker compose -f docker-compose.prod.yml --env-file .env.production up -d
```

`up -d` recreates the app container with the new settings, using the image from the last deploy
(`latest`). The file is the only copy, so keep a backup of it somewhere safe (a password manager works).

Deploys log in with the `admin` password, so SSH password logins must stay enabled. Use a long,
unique password, and consider `fail2ban` to slow down guessing on your SSH port.

`INTERNAL_API_SECRET` and `PAGE_SIGNING_SECRET` in `.env.production` must match the Worker secrets
from step 1.

## 5. Automatic deploys (GitHub Actions)

`.github/workflows/deploy.yml` runs on every push to `main`:

1. **check**: lint, typecheck, tests
2. **build**: builds the `app`, `migrate` and `landing` images and pushes them to GHCR
   (`ghcr.io/dingzhanjun/quick-pages-app` / `-migrate` / `-landing`, tagged with the commit SHA and `latest`)
3. **deploy**: with `appleboy/ssh-action@v1`, writes `docker-compose.prod.yml` into
   `~/quick-pages` (settings in `.env.production` are left alone), pulls that commit's
   images (logging in to GHCR with the workflow's short-lived token, logging out right after) and
   runs `docker compose up -d`. Migrations run first; the job fails, printing the logs, if the app or
   `web` isn't healthy within 3 minutes. If migrations fail, the previous app version keeps running.

One-time setup:

```sh
# Repository secrets, stored in the "production" environment (gh CLI shown; the web UI works too).
# The deploy logs in with the admin password (appleboy/ssh-action `password`).
gh secret set VPS_PASSWORD    --env production          # prompts for the value; don't put it on the command line
gh secret set VPS_HOST        --env production --body "<VPS_IP>"
gh secret set VPS_USER        --env production --body "admin"
# Host key fingerprint the action pins (ECDSA: the key Go's SSH client negotiates first)
gh secret set VPS_HOST_FINGERPRINT --env production --body \
  "$(ssh-keygen -lf <(ssh-keyscan -t ecdsa -p <SSH_PORT> <VPS_IP> 2>/dev/null) | awk '{print $2}')"
gh secret set VPS_PORT        --env production --body "<SSH_PORT>"
gh variable set VPS_APP_DIR   --env production --body "quick-pages"
```

`VPS_HOST_FINGERPRINT` pins the server's host key, so a deploy can't be redirected to another
machine. If a deploy fails with a fingerprint mismatch after the server's SSH keys change, update it.
Verify the fingerprint once (`ssh-keygen -lf <(ssh-keyscan -t ecdsa -p <SSH_PORT> <VPS_IP>)`) against
`sudo ssh-keygen -lf /etc/ssh/ssh_host_ecdsa_key.pub` on the server. You can add required
reviewers to the `production` environment (Settings → Environments) to approve each deploy.

Then push to `main`. The workflow runs only on pushes to `main`; there is no manual trigger.

The first admin comes from `ADMIN_EMAILS` in `.env.production` (comma-separated). After the first
deploy, sign up on https://app.levrapage.com with that address and confirm it; you're then an admin
(dashboard → Admin). Add or remove further admins on https://app.levrapage.com/admin/admins.

The contact form on https://levrapage.com emails messages to `CONTACT_EMAIL` (or, if that's empty,
the first address in `ADMIN_EMAILS`) through Brevo, with Reply-To set to the visitor. The `web`
container gets only `BREVO_API_KEY`, `EMAIL_FROM`, `CONTACT_EMAIL` and `ADMIN_EMAILS`.

Worker changes are not deployed by this workflow. Run `pnpm deploy` in `apps/worker`.

### Manual deploy (fallback)

From a full checkout on any machine with Docker: `docker compose -f docker-compose.prod.yml
--env-file .env.production up -d --build` builds locally instead of pulling from GHCR.

## 6. Backups

The database is the source of truth (files live in R2). A nightly dump, kept for 14 days, via
crontab (`crontab -e` on the VPS):

```
30 2 * * * cd ~/quick-pages && mkdir -p backups && docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U quickpage quickpage | gzip > backups/quickpage-$(date +\%F).sql.gz && find backups -name '*.sql.gz' -mtime +14 -delete
```

Copy `backups/` off the server regularly (for example to a separate R2 bucket or another machine).
A backup on the same disk doesn't protect against losing the VPS.

## Checklist before going public

- [ ] `https://app.levrapage.com/api/health` returns `{"ok":true}`
- [ ] Sign-up email arrives (Brevo) and the link confirms the account
- [ ] Google sign-in works
- [ ] Upload → admin email → approve → page live at `https://go.levrapage.com/<slug>/`
- [ ] "Report page" link on a live page opens the report form
- [ ] Password-protected page: wrong passwords are blocked after the rate limit kicks in
- [ ] `http://<vps-ip>` (direct) does not answer: no published ports
