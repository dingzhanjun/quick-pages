# quick-page

Publish a static website by uploading a ZIP (or a single HTML file). Every page is reviewed by an
admin before it goes live at `https://go.levrapage.com/<slug>/`.

- **Upload**: a ZIP whose top level has `index.html` or `index.htm` (any number of pages, CSS,
  images and fonts), or one `.html` file. Up to 50 MB.
- **Safe by design**: hosted pages can't run JavaScript or load anything from other sites. Scripts,
  event handlers, forms and external resources are removed automatically (YouTube and Google Maps
  embeds are allowed). The owner and reviewer see a report of what changed.
- **Owner controls**: choose the address, set an optional password, pick how long the page stays
  online (24 hours to forever), upload new versions, rename, delete.
- **Moderation**: review queue with previews, approve / reject with a reason, visitor reports,
  takedowns, account suspension, and admin management.
- **Link previews**: the entry page gets Open Graph tags (title and preview image).

## How it's built

| Part                   | What it does                                                                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`             | Next.js 16 app at `app.levrapage.com`: sign-up and sign-in (Better Auth), uploads, dashboard, admin. Background jobs (pg-boss) process uploads. PostgreSQL via Drizzle.           |
| `apps/worker`          | Cloudflare Worker at `go.levrapage.com`: serves published pages from R2 using a KV lookup, enforces passwords and previews, and sends a strict no-script Content Security Policy. |
| `apps/landing`         | Next.js 16 intro page at `levrapage.com` (no database or login; runs in Docker as the `web` service).                                                                             |
| `packages/zip`         | Validates and sanitizes uploads (ZIP safety checks, HTML/CSS/SVG sanitizing, path rewriting, Open Graph).                                                                         |
| `packages/page-access` | Signing shared by the app and the Worker (page passwords, unlock cookies, preview links).                                                                                         |

Production runs the app in Docker on a VPS behind a Cloudflare Tunnel; the Worker, R2 and KV run on
Cloudflare. Pushes to `main` test, build and deploy the app automatically.

## Docs

- [`PLAN.md`](PLAN.md): decisions, architecture, data and security model, known limitations
- [`DEPLOY.md`](DEPLOY.md): production setup and operations runbook
- [`CLAUDE.md`](CLAUDE.md): developer guide (commands, code map, invariants)
- [`docs/PROPOSAL.md`](docs/PROPOSAL.md): the original product proposal

## Local development

Requires Node 22, pnpm and Docker.

```sh
pnpm install
cp apps/web/.env.example apps/web/.env              # set BETTER_AUTH_SECRET, INTERNAL_API_SECRET, PAGE_SIGNING_SECRET
cp apps/worker/.dev.vars.example apps/worker/.dev.vars  # same INTERNAL_API_SECRET and PAGE_SIGNING_SECRET
pnpm db:up && pnpm db:migrate
pnpm dev        # app on http://localhost:3100, pages on http://localhost:8787, intro page on http://localhost:3200
pnpm test       # also: pnpm lint, pnpm typecheck
```

Locally, emails are printed to the terminal instead of being sent.
