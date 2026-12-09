# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**quick-page**: users upload a ZIP of a static, script-free website (or a single HTML file, published as `index.html`); an admin approves it; it is published at `pages.levrallc.com/<slug>/`. The app (sign-up, upload, dashboard, admin) runs at `levrallc.com`.

`PLAN.md` is the agreed implementation plan (decisions, data model, security model, phases) and takes precedence over `README.md`, which is the original product proposal. All phases are implemented and the service is **live in production** (see "Production" below); `DEPLOY.md` is the step-by-step runbook.

## Commands

Run from the repo root (pnpm workspace; Node 22).

```sh
pnpm install
pnpm db:up            # Postgres 17 in Docker (docker-compose.yml), port 5432
pnpm db:migrate       # apply Drizzle migrations
pnpm dev              # web on http://localhost:3100, worker on http://localhost:8787
pnpm lint | pnpm typecheck | pnpm test | pnpm build | pnpm format
pnpm db:generate      # after editing apps/web/src/db/schema.ts — commit the generated SQL in apps/web/drizzle/
```

Single package / single test:

```sh
pnpm --filter @quick-page/zip test                        # one package
pnpm --filter @quick-page/worker exec vitest run src/headers.test.ts -t "nosniff"
```

- The web dev server uses port **3100** (3000 is used by other local projects).
- `apps/web` reads `.env` (copy from `.env.example`; set `BETTER_AUTH_SECRET`); `drizzle.config.ts` and `scripts/` load it themselves. Server env is validated in `src/lib/env.ts` — add new variables there. Blank values count as unset. Locally, emails are printed to the dev-server log instead of sent. Turnstile is optional and off unless both `TURNSTILE_*` keys are set (Cloudflare's always-pass test keys `1x00000000000000000000AA` / `1x0000000000000000000000000000000AA` work for local testing).
- Run the hourly cleanup now: `pnpm --filter @quick-page/web jobs:cleanup` (queues it; the running app executes it and logs `[cleanup] {...}`).
- Make someone admin locally: `pnpm --filter @quick-page/web admin:grant <email>` (add `--revoke` to undo). The user must have signed up. In production, see "Production" (the script isn't in the image).
- After changing `apps/worker/wrangler.jsonc`, run `pnpm --filter @quick-page/worker types` to regenerate `worker-configuration.d.ts` (committed).
- `apps/web` typecheck runs `next typegen` first (needed for globals like `LayoutProps`).

## Layout

- `apps/web` — Next.js 16 (App Router, `src/`, Tailwind 4, `cacheComponents` on). **Read `apps/web/AGENTS.md` and the bundled docs in `node_modules/next/dist/docs/` before writing Next.js code**; this version differs from older Next.js. With Cache Components, route handlers that hit the DB must `await connection()` first. DB access: `src/db` (Drizzle + postgres.js, `snake_case` casing; server-only).
- Auth (`apps/web/src/lib/auth.ts`): Better Auth with the Drizzle adapter. Its tables live in `src/db/auth-schema.ts` and are hand-maintained; keep them in sync with Better Auth's field names. Extra user columns also need `user.additionalFields` (with `input: false` for anything users must not set, like `isAdmin`). When Turnstile keys are set, sign-up, sign-in and password reset require a token in the `x-captcha-response` header (the captcha plugin is only registered then); without keys the forms hide the widget. Server code gets the user through `src/lib/session.ts` (`getSession` / `requireUser` / `requireAdmin`); those read request headers, so with Cache Components they must run inside `<Suspense>`. `src/proxy.ts` (Next 16's renamed middleware) only does a fast signed-out redirect plus the CSRF origin check for every non-GET `/api/*` request; pages must still check the session themselves.
- `apps/worker` — Cloudflare Worker for `pages.levrallc.com`. Bindings: `SITES` (R2: site files at `sites/<pageId>/<deployId>/…`, original uploads (ZIP or HTML, as uploaded) at `uploads/<pageId>/<deployId>`) and `PAGES` (KV, `slug → {pageId, deployId, expiresAt, password info}`, written only on approval). `src/internal.ts` is a small storage API under `/_internal/` that `apps/web` (`src/lib/storage.ts`) calls with `INTERNAL_API_SECRET`, so the VPS never holds Cloudflare credentials; without the secret it answers like a missing page. Locally the secret lives in `apps/worker/.dev.vars` and must match `apps/web/.env`. Local R2/KV state persists in `.wrangler/state` at the repo root; inspect it with `npx wrangler r2 object get quick-page-sites/<key> --local --persist-to ../../.wrangler/state --pipe` from `apps/worker`.
- Page lifecycle (`apps/web/src/lib/page-lifecycle.ts`): a page has one live deploy and at most one pending deploy. A new upload (`POST /api/uploads` with `pageId`) or a rename replaces the pending deploy (`supersedePendingDeploy` marks it `superseded` and deletes its files); the processing job only moves a deploy to `pending_review` if it is still `processing`. `deploys.slug` is the address a deploy was built for. A rename re-processes the newest version's original ZIP for the new slug, and approving a deploy whose slug differs from `pages.slug` applies the rename. `isSlugTaken` counts both page slugs and slugs of active deploys. Password and lifetime changes apply immediately via `syncLivePage`, which rewrites the KV entry. Expiry is counted from the live deploy's `reviewedAt`. Owner actions are Server Actions in `app/dashboard/pages/[pageId]/actions.ts`; each one re-checks ownership because Server Actions are public endpoints.
- Moderation (`apps/web/src/lib/moderation.ts`, UI under `app/admin/`): `approveDeploy` writes the KV entry first, then the database, then deletes the replaced live deploy's files, so a failed approval can simply be retried. It also applies renames (`deploys.slug` ≠ `pages.slug`). `rejectDeploy` keeps the live version. `takeDownPage` unpublishes the page and deletes its files; the row stays, so the slug can never be reused. `suspendUser` takes down all the user's pages, deletes their sessions, and sets `user.suspended_at`, which a Better Auth `session.create.before` hook checks to block sign-in. Reports come from the public `/report?page=<slug>` form, which verifies Turnstile server-side via `lib/turnstile.ts` when it is turned on. The Worker appends fixed, script-free page controls (`pageControlsHtml`, via HTMLRewriter) to every live HTML response, but not to previews: "↑ Top" (a `#` link, hidden near the top where CSS scroll-driven animations are supported) and "Report page". Every admin Server Action re-checks `isAdmin`.
- Limits and cleanup: `src/lib/quotas.ts` enforces `MAX_PAGES_PER_USER` (taken-down pages don't count) and `MAX_UPLOADS_PER_HOUR` (new pages, new versions and renames all count) in `/api/uploads` and `requestRename`; admins are exempt. `src/jobs/cleanup.ts` runs hourly through a pg-boss schedule. It expires pages past `expiresAt` (unpublish plus delete files; the Worker already answers 410 from `expiresAt` before that), deletes rejected deploys' files after 30 days, fails deploys stuck in processing for more than 6 h, sweeps stale ZIPs in `UPLOAD_DIR`, and deletes unverified accounts older than 7 days. Each step is idempotent and isolated, so one failing step doesn't stop the others.
- Page serving (`apps/worker/src/serve.ts`): `/<slug>/<path>` → KV `PageEntry` → R2 `sites/<pageId>/<deployId>/<path>`; `/<slug>` redirects to `/<slug>/`, folders to their `index.html`, the site's own `404.html` is used when present; expired entries get 410. Worker-only routes live under `/_qp/` (slugs can't start with `_`): `/_qp/unlock/<slug>` (password form POST) and `/_qp/preview?token=` (sets a preview cookie so one browser sees a pending deploy at the real address, which keeps rewritten `/<slug>/…` paths working). Grants are path-scoped (`Path=/<slug>/`) HttpOnly cookies named `qp-access` / `qp-preview`, `__Secure-`-prefixed on HTTPS. All signing (page password hashes, grants, preview tokens) lives in `packages/page-access`, shared by both apps, with `PAGE_SIGNING_SECRET` in both `apps/web/.env` and `apps/worker/.dev.vars`. Page passwords use a keyed HMAC, not a slow KDF, because free-plan Workers get ~10 ms CPU per request; online guessing must be limited by a Cloudflare rate-limit rule on `/_qp/unlock/*` (Phase 9). Owners and admins open previews through `apps/web` `GET /preview/<deployId>`, which checks access and mints a 1-hour token. `publishPage` / `unpublishPage` in `src/lib/storage.ts` write and remove the KV entry.
- Upload flow: `POST /api/uploads` (multipart: slug, description, lifetime, file = a ZIP or a single `.html`; max 50 MB, set in `src/lib/upload-limits.ts`) saves the ZIP to `UPLOAD_DIR`, creates the `pages` + `deploys` rows and enqueues a pg-boss job (`src/jobs/`, started from `src/instrumentation.ts` inside the Next.js server). `processDeploy` runs `@quick-page/zip`, writes files through the Worker, and moves the deploy to `pending_review`. A `ZipError` fails the deploy with the user-safe message in `deploys.failure_reason`; other errors are retried. **`/api/uploads` is excluded from `proxy.ts` on purpose**: the proxy buffers request bodies and silently truncates them at 10 MB. Any new large-body route must be excluded too and run `isAllowedRequestOrigin` itself.
- `packages/page-access` — WebCrypto-only signing helpers plus the `PageEntry` KV type, consumed as source by both apps (listed in `transpilePackages`).
- `packages/zip` — pure TypeScript, imported by `apps/web` as source (`exports` points at `src/index.ts`, no build step). Entry points: `processZip(bytes, { slug })` and `processHtml(bytes, { slug })` (single HTML file → `index.html`, same sanitizer; `isZip()` picks between them by content) → `{ files, totalSize, report }`, or throw `ZipError` (with a user-safe message and a `code`) when the whole upload must be rejected. Pipeline: `read-zip.ts` validates the central directory before decompressing anything (yauzl, names decoded and checked by `paths.ts`) → hidden/OS junk dropped and a single top-level folder becomes the root; the root must have `index.html` or `index.htm` (`INDEX_PAGES`) → `content-types.ts` allowlist removes other files → `html.ts` (parse5, element allowlist) / `css.ts` (css-tree) sanitize and rewrite, `svg.ts` rejects unsafe standalone SVGs. With `pageUrl` set (the job passes `${PAGES_URL}/<slug>/`), `opengraph.ts` adds `og:title` (`<title>`, else first `<h1>`), `og:image` (the first usable `<img>` as an absolute URL; an embedded `data:` PNG/JPEG/GIF/WebP up to 5 MB is extracted to `og-image-<hash>.<ext>` at the site root and published with the site, while the page keeps embedding it), `og:url`, `og:type` and `twitter:card` to the **entry page only** (root `index.html`/`index.htm`, or a single uploaded HTML file), without overriding tags the owner set. Every URL goes through `urls.ts` `classifyUrl`, which reads URLs the way browsers do (strips control chars, treats `\` as `/`). Changes are recorded via `ReportBuilder` for the owner and reviewer. Tests build hostile ZIPs byte-by-byte with `src/testing/build-zip.ts`.
- Lint: `apps/web` uses its own Next.js ESLint config; everything else uses the root `eslint.config.mjs`.

## Decisions (supersede README.md)

- Public sign-up; verified email required to upload; owners manage only their own pages.
- Auth: Better Auth with email + password and Google OAuth; email via Brevo (transactional API, called with fetch in `src/lib/email.ts`). Not Auth.js.
- Owner-chosen slugs. The upload form requires a description (10–500 chars; rules in `apps/web/src/lib/page-input.ts`, shared by form and API). Lifetime per page: 24h / 7d / 30d / forever, counted from approval.
- Optional per-page password, enforced by the Worker.
- No JavaScript and no external resources on hosted pages — everything must be in the ZIP — except YouTube and Google Maps iframe embeds. Uploaded JS is stripped automatically and the removals are reported.
- Every upload, re-upload and slug rename needs admin approval. Admins (no role system): `src/lib/admins.ts` `isPlatformAdmin` = the `is_admin` flag (set on `/admin/admins`) **or** a confirmed email listed in `ADMIN_EMAILS`. The list is read live and never written to the database. A `customSession` plugin in `lib/auth.ts` puts the result on `session.user.isAdmin`; code reading users straight from the database must use `isPlatformAdmin` / `listAdmins`, not the raw column.
- Background jobs: pg-boss (Postgres). No Redis.
- Deploy: `docker-compose.prod.yml` (postgres, one-shot `migrate`, `app`, `cloudflared`) on a VPS; the image comes from the root `Dockerfile` (Next standalone output, targets `app` and `migrate`). The app is reachable only through the Cloudflare Tunnel, which is what makes trusting `cf-connecting-ip` safe, so never publish the app's port. `next build` needs no secrets (`env.ts` uses placeholders during the build phase); the server validates the real env at startup and refuses to start without production secrets. Worker via `wrangler deploy`. See `DEPLOY.md`.

## Production

Live at `https://levrallc.com` (app) and `https://pages.levrallc.com` (published pages). The repo `github.com/dingzhanjun/quick-pages` is **public**, so never commit secrets, server addresses or `.env.production`.

- **App (VPS)**: Ubuntu, user `admin`, folder `~/quick-pages` holding only `docker-compose.prod.yml` and `.env.production`, with no source checkout. Containers: `postgres`, one-shot `migrate`, `app`, and `cloudflared`. The VPS publishes no web ports: all traffic arrives through the Cloudflare Tunnel, whose public hostnames `levrallc.com` and `www.levrallc.com` point to `http://app:3000`. `www` is redirected to the apex in `next.config.ts`.
- **App deploys = push to `main`.** `.github/workflows/deploy.yml` runs check (lint, typecheck, tests), then build (pushes `ghcr.io/dingzhanjun/quick-pages-app` and `-migrate`, tagged with the commit SHA and `latest`), then deploy. Deploy uses `appleboy/ssh-action@v1` with password auth, writes the compose file and `.env.production` on the server, pulls that SHA, runs `docker compose up -d`, and waits for the health check. Nothing else triggers it: no manual runs and no other branches.
- **GitHub environment `production`** (deployments restricted to `main`):
  - Secrets: `VPS_HOST`, `VPS_PORT`, `VPS_USER`, `VPS_PASSWORD`, `VPS_HOST_FINGERPRINT`.
  - Variable: `VPS_APP_DIR` = `quick-pages`.
  - `VPS_HOST_FINGERPRINT` must be the server's **ECDSA** host key fingerprint: the action's Go SSH client negotiates ECDSA, and the ED25519 fingerprint fails with "host key fingerprint mismatch".
- **Production settings** live **only on the server** in `~/quick-pages/.env.production`. Deploys never write it, and the deploy fails if it's missing. To change a setting: edit it on the server, then `docker compose -f docker-compose.prod.yml --env-file .env.production up -d` in `~/quick-pages`. Email goes through Brevo (`BREVO_API_KEY`). Turnstile is off (keys empty). Any local `.env.production` is only a backup and may be stale.
- **Worker**: deployed **by hand, not by CI**: `cd apps/worker && npx wrangler deploy` (needs `npx wrangler login`). Resources: Worker `quick-page-pages` with custom domain `pages.levrallc.com`, R2 bucket `quick-page-sites`, KV namespace `PAGES` (id in `wrangler.jsonc`). Worker secrets `INTERNAL_API_SECRET` and `PAGE_SIGNING_SECRET` must equal the values in `.env.production`. If they drift, uploads fail at the storage step and previews and passwords break.
- **Admins in production**: put the initial admin's email in `ADMIN_EMAILS` in the server's `.env.production`, then restart as above. They become admin once signed up with a confirmed email. Other admins are added or removed on `/admin/admins`. Fallback: `update "user" set is_admin = true …` via `psql` in the postgres container.
- **Claude may not set credentials**: GitHub secrets that contain passwords or API keys, and Worker secrets, are set by the user. Give them a command that reads the value from `.env.production` (or prompts) rather than handling the value yourself.
- **Still recommended**: a Cloudflare rate-limiting rule on `pages.levrallc.com` `/_qp/unlock/*`, because page passwords use a fast keyed hash.

## Security invariants (do not regress)

- `pages.levrallc.com` is same-_site_ as the app: app cookies must be host-only with the `__Host-` prefix, and every mutating API route must verify `Origin` and use CSRF protection. SameSite alone does not protect against hosted pages.
- No JS on hosted pages, enforced in three layers:
  1. The sanitizer in `packages/zip` removes scripts, `on*=` handlers, `javascript:` URLs, scripts in SVG, `<object>/<embed>/<form>/<base>`, and external references.
  2. The Worker sends the strict CSP from `apps/worker/src/headers.ts` on **every** response.
  3. A human approves every page.
- Because scripts can't run, pages are not served with `CSP: sandbox`. That keeps them same-origin, so password cookies protect assets as well as HTML.
- KV only ever points at approved deploys. Re-uploads stay pending while the approved version keeps serving. Previews of pending deploys use short-lived signed URLs.
- ZIP safety: inspect entries before extracting. Reject `../`, absolute paths and symlinks. Cap file count, expanded size and compression ratio. Rewrite absolute asset paths (`/css/x.css` → `/<slug>/css/x.css`) in HTML and CSS.
