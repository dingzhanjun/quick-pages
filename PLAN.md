# quick-page — Implementation Plan

Upload a ZIP of a static, script-free website (or a single HTML file) → admin approves → it is published at `go.levrapage.com/<slug>/`.

**Status: all phases are implemented and live** at `https://app.levrapage.com` and `https://go.levrapage.com`. Operations are in `DEPLOY.md`, and the original product proposal is in `docs/PROPOSAL.md`.

## Decisions

| Topic              | Decision                                                                                                                                                                                                                                                          |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Users              | Public sign-up; verified email required to upload; owners manage only their own pages                                                                                                                                                                             |
| Auth               | Email + password (verification, reset) and Google OAuth via Better Auth; emails via Brevo (transactional API); built-in rate limiting (3 sign-ups / 10 s per IP); optional Cloudflare Turnstile, off by default                                                   |
| App URL            | `app.levrapage.com`; `levrapage.com` is an intro page (separate Next.js app, `www` → apex). Next.js in Docker on a VPS, reachable only through a Cloudflare Tunnel                                                                                                |
| Page URL           | `go.levrapage.com/<slug>/` — owner-chosen slug, served by a Cloudflare Worker                                                                                                                                                                                     |
| Content            | Static only. **No JavaScript.** A ZIP (entry page `index.html` or `index.htm`; any number of pages and stylesheets) or a single HTML file (published as `index.html`). Uploaded JS is stripped automatically and the removals are shown to the reviewer and owner |
| External resources | None — every image/CSS/font must be in the ZIP. Exception: YouTube and Google Maps `<iframe>` embeds                                                                                                                                                              |
| Approval           | Every upload, re-upload and slug rename needs admin approval. Admins: confirmed accounts listed in `ADMIN_EMAILS`, plus accounts promoted on `/admin/admins`                                                                                                      |
| Access             | Public, with optional per-page password                                                                                                                                                                                                                           |
| Lifetime           | Owner picks per page: 24h / 7d / 30d / until deleted; clock starts at approval                                                                                                                                                                                    |
| Limits             | Uploads (ZIP or HTML) up to 50 MB; 100 MB unzipped per page; 3 pages per user and 10 uploads per hour (`MAX_PAGES_PER_USER`, `MAX_UPLOADS_PER_HOUR`); admins exempt                                                                                               |
| Settings           | Production `.env.production` lives only on the server; deploys never overwrite it                                                                                                                                                                                 |
| Deploys            | App: GitHub Actions on push to `main` (test → build images to GHCR → `appleboy/ssh-action`). Worker: `wrangler deploy` by hand                                                                                                                                    |

## Architecture

```
app.levrapage.com (VPS, Docker)              go.levrapage.com (Cloudflare Worker)
  Next.js: UI, API, auth, admin             reads KV: slug → {pageId, deployId, expiresAt, pw…}
  pg-boss jobs: ZIP processing, cleanup     streams files from R2: sites/<pageId>/<deployId>/…
  Postgres: users, pages, deploys           strict CSP on every response
        │                                          ▲
        └── writes R2 objects + KV entries ────────┘   via the Worker's internal API (shared secret);
                                                      KV only ever points at approved deploys
```

Monorepo (pnpm workspaces): `apps/web` (Next.js), `apps/worker` (Cloudflare Worker), `packages/zip` (ZIP validation + sanitizing, pure and heavily tested).

### Data model (Postgres, Drizzle)

- Auth tables managed by Better Auth (`user` gets `isAdmin`, set when promoted on the Admins page, and `suspendedAt`).
- `pages`: id, owner_id, slug (unique), description (required), live_deploy_id, pending_deploy_id, password_hash, password_version, lifetime, expires_at, status (`pending` / `live` / `expired` / `taken_down`), created_at.
- `deploys`: id, page_id, slug (the address it was built for; differs from the page's while a rename is pending), original_filename, storage_prefix, file_count, total_size, sanitizer_report (JSON: what was removed/rewritten), status (`uploading` / `processing` / `failed` / `pending_review` / `approved` / `rejected` / `superseded`), review_note, reviewed_at, created_at.
- `reports`: id, page_id, reason, reporter_email, created_at.

## Security model

- **No JS, enforced three ways**
  1. Sanitizer at upload: drop `.js`/`.mjs` and other non-static files; parse HTML with an allowlist sanitizer and remove `<script>`, `on*=` attributes, `javascript:`/`data:` URLs in links, `<object>`, `<embed>`, `<form>`, `<base>`, `<meta http-equiv="refresh">`; sanitize SVGs; keep `<iframe>` only when `src` is YouTube (`youtube-nocookie.com`) or Google Maps embed; remove external `<link>`/`src`/CSS `url()`/`@import` references.
  2. Worker CSP on every response: `default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self'; frame-src https://www.youtube-nocookie.com https://www.youtube.com https://www.google.com; script-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'`, plus `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
  3. Human approval before anything is public.
- **Same-site with the app**: app session cookies use the `__Host-` prefix; every mutating API route checks `Origin` and CSRF tokens.
- **ZIP safety**: inspect entries before extracting; reject `../`, absolute paths and symlinks; cap file count, expanded size and compression ratio; ignore `__MACOSX/` and `.DS_Store`; if everything sits under one top-level folder, use that folder as the root; require `index.html`.
- **Path rewriting**: absolute paths in HTML/CSS (`/css/x.css`) → `/<slug>/css/x.css`.
- **Passwords**: Worker shows a form, sets an HttpOnly, path-scoped (`/<slug>/`) cookie signed with HMAC over slug + password_version. Changing the password invalidates old cookies. Covers HTML and assets. Passwords are stored as a keyed HMAC (Workers' free-plan CPU budget rules out slow KDFs); add a Cloudflare rate-limiting rule on `/_qp/unlock/*` at deploy.
- **Previews** of pending deploys: `go.levrapage.com/_qp/preview?token=…` (short-lived HMAC token, minted by the app for the owner or an admin) sets a cookie scoped to `/<slug>/`, and the Worker then serves the pending deploy at the real address to that browser. A separate preview path wouldn't work because rewritten links point at `/<slug>/…`. Same CSP.

## Phases

1. **Scaffold** — pnpm monorepo, TypeScript, ESLint/Prettier, Vitest; docker-compose with Postgres; Drizzle migrations; `wrangler dev` with local R2 + KV. Update CLAUDE.md with real commands.
2. **`packages/zip`** (test-first) — entry inspection, limits, root detection, extraction, HTML/CSS/SVG sanitizer, path rewriting, sanitizer report. Malicious-ZIP fixtures.
3. **Auth** — Better Auth (email/password, verification, reset, Google), Brevo email, optional Turnstile, `__Host-` cookies, Origin/CSRF middleware, admin flag.
4. **Upload pipeline** ✅ — upload form with a **required description** (10–500 chars, `src/lib/page-input.ts`, validated in the form and the API; shown to the reviewer), slug picker (`a-z0-9-`, 3–60 chars, unique, reserved names), lifetime choice. The ZIP (max 50 MB) is uploaded **through the app** rather than presigned to R2 (simpler, no R2 credentials or bucket CORS; stays under Cloudflare's 100 MB proxy limit). Revisit direct-to-R2 uploads if paid plans with bigger pages are added. pg-boss job: process → write files via the Worker's internal API to `sites/<pageId>/<deployId>/` (keyed by page id so slug renames don't move files) and archive the original ZIP at `uploads/<pageId>/<deployId>.zip` → `pending_review` → email admins.
5. **Worker** ✅ — slug → KV → R2 streaming, content types, directory → `index.html`, page's own `404.html`, expired / taken-down / not-found pages, CSP headers, password gate, preview route.
6. **Owner dashboard** ✅ — list pages and statuses, upload / re-upload, preview, view sanitizer report and rejection reasons, rename slug, set password, set lifetime, delete.
7. **Admin** ✅ — review queue with preview + sanitizer report, approve (flip KV pointer, set expiry, email owner) / reject with reason, reports inbox, takedown (delete KV entry and R2 objects), suspend user.
8. **Lifecycle & limits** ✅ — per-user quotas, upload rate limits (the pending-review cap is implied: one pending version per page), hourly pg-boss cleanup of expired pages, rejected/superseded deploys, stuck uploads and unconfirmed accounts.
9. **Deploy** ✅ (live) — VPS runs `docker-compose.prod.yml`: Postgres, a one-shot `migrate` service, the app, `web` (intro page, Next.js) and `cloudflared` (**Cloudflare Tunnel**, so no inbound ports, no origin certificates, and no way to bypass Cloudflare). `www` redirects to the apex in `apps/landing/next.config.ts`. Worker via `wrangler deploy` on custom domain `go.levrapage.com`; R2 bucket + KV namespace; Brevo sender domain DNS records (SPF/DKIM); Google OAuth client; optional Turnstile widget; rate-limit rule on `/_qp/unlock/*`; nightly `pg_dump`. Step-by-step in `DEPLOY.md`.

## Added after the original plan

- **Single HTML upload**: a lone `.html` file is published as the page's `index.html`, with the same sanitizer.
- **`index.htm`** is accepted as an entry page (the Worker falls back to it for folder addresses).
- **Open Graph tags** on the entry page: `og:title` (from `<title>`, else the first `<h1>`), `og:image` (the first image as an absolute URL; an embedded `data:` image is extracted to `og-image-<hash>.<ext>`), `og:url`, `og:type`, `twitter:card`.
- **Page controls**: live pages get a fixed "↑ Top" link (script-free, hidden near the top where CSS supports it) and a "Report page" link.
- **Admin area**: Review queue, Reports, **Accounts** (Normal / Suspended filter, suspend / lift), **Admins** (promote / remove); `ADMIN_EMAILS` for the initial admins.
- **Brevo** instead of Resend; **Cloudflare Tunnel** instead of Caddy with origin certificates; Turnstile made optional.

## Known limitations

- KV is eventually consistent (up to ~60 s): approvals and deletions may take a minute to show. Takedowns also delete R2 objects so they stop immediately.
- Renaming a slug breaks the old URL (no redirect); the old slug becomes free.
- `go.levrapage.com` shares the registrable domain with the app; approval makes abuse unlikely, but a separate domain for pages (candidates noted: `pageowl.page`, `pagebee.app`, `pageorca.com`) would fully isolate reputation risk.
- Password-protected pages show no preview image in link previews (crawlers can't pass the password).
- Entry page names are case-sensitive (`index.html` / `index.htm`, lowercase). Exception: when a ZIP has no index page and only one HTML file at the top level, that file is published as `index.html` whatever its name. A single uploaded HTML file is always published as `index.html`.
- Open Graph tags apply to pages processed after the feature shipped; older pages get them on their next upload or rename.
- Without Turnstile, sign-up relies on rate limiting and email confirmation; turn Turnstile on if bot sign-ups appear.
