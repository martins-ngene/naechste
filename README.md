# Nächste

**Build Nextcloud apps from a sentence.**

Nächste ("next" in German) is an open-source app builder for Nextcloud.
Describe the app you want in plain English, preview it running inside a
throwaway Nextcloud, then install it into your own Nextcloud with one click.

> Status: early development. This repository currently holds the project
> foundation; the remaining features land step by step (see the build steps below).

## Why

Nextcloud's App Store grows when building an app is easy. Today a first app
means learning the app skeleton, `info.xml`, routing, controllers, the
frontend toolchain and a local Nextcloud setup before anything works. Nächste
compresses that into a sentence, then hands you real, readable code you can
keep, edit and publish.

## How it works

```
 "An app that extracts totals from receipt PDFs"
                    │
                    ▼
  ┌───────────────────────────────┐
  │  apps/web  (Next.js, Vercel)  │  prompt UI, preview, downloads
  └───────────────┬───────────────┘
                  │
        ┌─────────┴──────────┐
        ▼                    ▼
┌──────────────────┐  ┌───────────────────────┐
│ packages/        │  │ packages/sandbox      │
│ generator        │  │ Fly Machines client:  │
│ prompt → spec →  │  │ throwaway Nextcloud   │
│ Nextcloud app    │  │ to install & preview  │
│ files (OpenAI)   │  │ the generated app     │
└──────────────────┘  └───────────────────────┘
                  │
                  ▼
┌────────────────────────────────────────────┐
│ nextcloud-app/naechste_connector  (PHP)    │
│ installed in YOUR Nextcloud; receives and  │
│ installs generated apps (shared secret)    │
└────────────────────────────────────────────┘
```

| Part | Path | Role |
| --- | --- | --- |
| Web | `apps/web` | Next.js App Router UI and API routes. Deployed to Vercel. |
| Generator | `packages/generator` | Turns a prompt into an app spec, and the spec into Nextcloud app files. |
| Sandbox | `packages/sandbox` | Starts and destroys short-lived Nextcloud instances on Fly.io for previews. |
| Connector | `nextcloud-app/naechste_connector` | Nextcloud app that installs generated apps into your instance. |

## Local setup

Requirements: Node.js 24 (see `.nvmrc`; 22+ works), pnpm 10, git.

```bash
git clone https://github.com/martins-ngene/naechste.git
cd naechste
nvm use
pnpm install
cp .env.example .env
```

Fill in the required values in `.env` (each variable is explained in
`.env.example`), then start the web app:

```bash
pnpm dev
```

Open http://localhost:3000.

### Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the web app in development mode. |
| `pnpm build` | Builds every package and the web app. |
| `pnpm lint` | Lints every workspace. |
| `pnpm typecheck` | Type-checks every workspace. |
| `pnpm test` | Runs the unit and snapshot tests. |
| `pnpm --filter @naechste/sandbox image:push` | Builds and pushes the preview image to the Fly registry. |
| `pnpm --filter @naechste/generator gen "<prompt>" --out ./out/<appId>` | Generates an app from a sentence and validates it. |

### How generation works

The language model never writes code. It writes an **app spec**: a small,
validated JSON description of the app (entities, typed fields, views, an
optional dashboard widget). Deterministic templates then turn that spec into
the app: `info.xml`, routes, entities and mappers, a migration, a service with
input validation, OCS API controllers scoped to the logged-in user, a Vue 3
frontend built with `@nextcloud/vue`, the icon, a README and the license.

The frontend is the same for every app: it is built once
(`pnpm --filter @naechste/generator build:frontend`) and ships prebuilt in
each app, which reads its entities and fields from the page's initial state.
Generated apps therefore install without running npm.

Because every line of PHP comes from a reviewed template, the output always
has the same structure, passes `php -l` and Nextcloud's `info.xsd`, and
cannot contain code the model made up. Each generated app is checked before
it is returned:

- spec rules (app id, reserved names, table names, reachable views)
- `info.xml` against Nextcloud's App Store schema
- `php -l` on every PHP file (local PHP, or the `php:8.3-cli` Docker image)
- a full frontend build (optional, the app already ships a built bundle)

Generated apps target Nextcloud 35 (the current stable release).

### Try a generated app locally

`dev/docker-compose.yml` runs Nextcloud with a `custom_apps` folder you can
drop generated apps into. `--apps-dir` writes the app to a folder named after
its app id, which Nextcloud requires:

```bash
pnpm --filter @naechste/generator gen "A leave request app where employees submit requests with start date, end date, type (vacation/sick/other) and a note, and see their status" --apps-dir ./dev/custom_apps
cd dev && docker compose --env-file ../.env up -d
docker compose --env-file ../.env exec -u www-data nextcloud php occ app:enable <appId>
```

Then open http://localhost:8080 and log in with `SANDBOX_ADMIN_USER` and
`SANDBOX_ADMIN_PASSWORD` from `.env`.

### How previews work

`POST /api/preview` starts a throwaway Nextcloud with the app installed and
returns its URL and a login, usually ready within 30 to 40 seconds:

```json
{ "previewId": "d8d1499c947198", "url": "https://naechste-sandbox.fly.dev/p/d8d1499c947198",
  "username": "admin", "password": "<random per preview>", "expiresAt": "…" }
```

- **One Fly app, one Machine per preview.** Every preview is a Machine in
  `FLY_SANDBOX_APP` (`shared-cpu-1x`, 1 GB) running the image in
  `packages/sandbox/image`: Nextcloud 35 with SQLite, already installed, with
  skeleton files, the first-run wizard and the App Store turned off.
- **The app travels with the Machine.** The generated files are packed into a
  tar.gz and passed in the Machine config's `files`, so no registry, bucket or
  build step is involved. At boot the Machine sets its own random admin
  password and secret, unpacks the app into `custom_apps` and runs
  `occ app:enable`, which takes about 7 seconds.
- **Routing with `fly-replay`.** All previews share
  `https://<app>.fly.dev`. Opening `/p/<previewId>` stores the id in a cookie,
  and a Machine that receives a request for another preview answers with
  `fly-replay: instance=<id>`, so Fly's proxy replays it on the right Machine.
- **Cleanup.** A preview stops itself after `SANDBOX_TTL_MINUTES` and is
  destroyed by Fly (`auto_destroy`). Every new preview request also destroys
  expired ones first. At most `SANDBOX_MAX_PREVIEWS` (3) run at once; past
  that the API answers 429.
- **Cost.** A 30-minute preview on `shared-cpu-1x` with 1 GB costs well under
  one cent.

`GET /api/preview/:id` reports `booting`, `ready` or `expired`, and
`DELETE /api/preview/:id` destroys the preview. To rebuild the image after
changing it, run `pnpm --filter @naechste/sandbox image:push` (after
`fly auth docker` or `docker login registry.fly.io`).

### Environment

Configuration lives in `.env` (never committed). The web app validates it at
runtime, not at build time, and fails with a message naming each missing
variable. Required: `OPENAI_API_KEY`, `FLY_API_TOKEN` and
`CONNECTOR_SHARED_SECRET`. `SANDBOX_ADMIN_PASSWORD` is only used by the local
Docker Compose setup.

## Build steps

- [x] **Step 1:** monorepo foundation, environment config, docs
- [x] **Step 2:** generator: prompt → app spec → Nextcloud app files (PHP + Vue), validated with `php -l`, `info.xsd` and a frontend build; `POST /api/generate`
- [x] **Step 3:** sandbox: boot Nextcloud on Fly Machines, install the generated app, return a preview URL, auto-expire; `POST/GET/DELETE /api/preview`
- [ ] **Step 4:** web: prompt UI, live generation progress, file browser and in-browser preview
- [ ] **Step 5:** connector app: install generated apps into your own Nextcloud
- [ ] **Step 6:** download as zip, App Store pre-checks, GitHub export
- [ ] **Step 7:** polish, deploy to Vercel, demo video, write-up

## Contributing

Issues and pull requests are welcome. Please open an issue first for larger
changes so we can agree on the approach.

## License

[AGPL-3.0-or-later](LICENSE), in line with the Nextcloud ecosystem.
