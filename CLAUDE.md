# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**quick-page**: users upload a ZIP of a static, script-free website; an admin approves it; it is published at `pages.levrallc.com/<slug>/`. The app (sign-up, upload, dashboard, admin) runs at `levrallc.com`.

`PLAN.md` is the agreed implementation plan (decisions, data model, security model, phases) and takes precedence over `README.md`, which is the original product proposal. Phases 1 (scaffold) and 2 (ZIP processor) are done; check `PLAN.md` for what comes next.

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
- `apps/web` reads `.env` (copy from `.env.example`); `drizzle.config.ts` loads it itself.
- After changing `apps/worker/wrangler.jsonc`, run `pnpm --filter @quick-page/worker types` to regenerate `worker-configuration.d.ts` (committed).
- `apps/web` typecheck runs `next typegen` first (needed for globals like `LayoutProps`).

## Layout

- `apps/web` — Next.js 16 (App Router, `src/`, Tailwind 4, `cacheComponents` on). **Read `apps/web/AGENTS.md` and the bundled docs in `node_modules/next/dist/docs/` before writing Next.js code**; this version differs from older Next.js. With Cache Components, route handlers that hit the DB must `await connection()` first. DB access: `src/db` (Drizzle + postgres.js, `snake_case` casing; server-only).
- `apps/worker` — Cloudflare Worker for `pages.levrallc.com`. Bindings: `SITES` (R2, files at `sites/<slug>/<deployId>/…`) and `PAGES` (KV, `slug → {deployId, expiresAt, password info}`, written only by `apps/web` on approval). Local R2/KV state persists in `.wrangler/state` at the repo root.
- `packages/zip` — pure TypeScript, imported by `apps/web` as source (`exports` points at `src/index.ts`, no build step). Entry point: `processZip(bytes, { slug })` → `{ files, totalSize, report }`, or throws `ZipError` (with a user-safe message and a `code`) when the whole upload must be rejected. Pipeline: `read-zip.ts` validates the central directory before decompressing anything (yauzl, names decoded and checked by `paths.ts`) → hidden/OS junk dropped and a single top-level folder becomes the root → `content-types.ts` allowlist removes other files → `html.ts` (parse5, element allowlist) / `css.ts` (css-tree) sanitize and rewrite, `svg.ts` rejects unsafe standalone SVGs. Every URL goes through `urls.ts` `classifyUrl`, which reads URLs the way browsers do (strips control chars, treats `\` as `/`). Changes are recorded via `ReportBuilder` for the owner and reviewer. Tests build hostile ZIPs byte-by-byte with `src/testing/build-zip.ts`.
- Lint: `apps/web` uses its own Next.js ESLint config; everything else uses the root `eslint.config.mjs`.

## Decisions (supersede README.md)

- Public sign-up; verified email required to upload; owners manage only their own pages.
- Auth: Better Auth with email + password and Google OAuth; email via Resend. Not Auth.js.
- Owner-chosen slugs. The upload form requires a description (10–500 chars; rules in `apps/web/src/lib/page-input.ts`, shared by form and API). Lifetime per page: 24h / 7d / 30d / forever, counted from approval.
- Optional per-page password, enforced by the Worker.
- No JavaScript and no external resources on hosted pages — everything must be in the ZIP — except YouTube and Google Maps iframe embeds. Uploaded JS is stripped automatically and the removals are reported.
- Every upload, re-upload and slug rename needs approval by the single admin (`isAdmin` flag; no role system).
- Background jobs: pg-boss (Postgres). No Redis.
- Deploy: Next.js + Postgres via Docker on a VPS behind Cloudflare; Worker via `wrangler deploy`. DNS for `levrallc.com` is on Cloudflare.

## Security invariants (do not regress)

- `pages.levrallc.com` is same-_site_ as the app: app cookies must be host-only with the `__Host-` prefix, and every mutating API route must verify `Origin` and use CSRF protection. SameSite alone does not protect against hosted pages.
- No JS on hosted pages, enforced in three layers:
  1. The sanitizer in `packages/zip` removes scripts, `on*=` handlers, `javascript:` URLs, scripts in SVG, `<object>/<embed>/<form>/<base>`, and external references.
  2. The Worker sends the strict CSP from `apps/worker/src/headers.ts` on **every** response.
  3. A human approves every page.
- Because scripts can't run, pages are not served with `CSP: sandbox`. That keeps them same-origin, so password cookies protect assets as well as HTML.
- KV only ever points at approved deploys. Re-uploads stay pending while the approved version keeps serving. Previews of pending deploys use short-lived signed URLs.
- ZIP safety: inspect entries before extracting. Reject `../`, absolute paths and symlinks. Cap file count, expanded size and compression ratio. Rewrite absolute asset paths (`/css/x.css` → `/<slug>/css/x.css`) in HTML and CSS.
- `pages.owner_id` has no foreign key yet. It will reference the Better Auth user table once auth lands in Phase 3.
