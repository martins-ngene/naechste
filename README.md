# Nächste

[![CI](https://github.com/martins-ngene/naechste/actions/workflows/ci.yml/badge.svg)](https://github.com/martins-ngene/naechste/actions/workflows/ci.yml)

**Build Nextcloud apps from a sentence.**

Nächste ("next" in German) is an open-source app builder for Nextcloud.
Describe the app you want in plain English, preview it running inside a
throwaway Nextcloud, then install it into your own Nextcloud with one click.

> Status: early development. Generation, previews, downloads, GitHub export
> and the connector all work; a hosted version and a demo are next (see the
> build steps below).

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
│ installs generated apps (per-instance key) │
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

### Using the builder

The home page is the whole product:

1. **Describe** the app and press **Generate** (or ⌘/Ctrl + Enter). Progress
   streams from `POST /api/generate/stream` as newline-delimited JSON, one
   line per stage: designing the spec, repairing it if the first attempt
   failed validation, rendering the files, and the App Store checks.
2. **Look at it.** *Preview* draws the app's screens in the browser from the
   spec, instantly, with a sample record you can add to, edit and delete.
   *Files* is a read-only browser of every generated file. *Spec* lets you
   edit the spec and render again without calling the model. *App Store
   checks* lists what publishing still needs.
3. **Change it in words.** Type a change such as “add a due date field”
   under **Change this app**. The model gets the current spec and the
   request and returns the updated spec; the app id never changes, so
   installing again updates the app you already installed. Send
   `{ "spec": …, "instruction": "…" }` to `POST /api/generate` or
   `/api/generate/stream` to do the same through the API.
4. **Run it for real** with **Start a Nextcloud preview** (see below), which
   opens the actual PHP and Vue app in a throwaway Nextcloud in a new tab.
5. **Ship it:** download it, export it to GitHub, or install it into your own
   Nextcloud through the connector. **Publishing details** (author, email,
   repository, version) are written into `info.xml` first.

The last generated app is kept in the tab's session storage, so a reload or
the GitHub sign-in round trip doesn't lose it.

### Install into your own Nextcloud

Enable the [Nächste Connector](nextcloud-app/naechste_connector) app in your
Nextcloud, copy the URL and key from its admin settings, and paste them into
**Install to my Nextcloud**. The browser signs each request with the key and
sends the app straight to your Nextcloud, so this also works for a Nextcloud
on `localhost` or your home network, and the Nächste server never sees the
key. To package the connector for another server:

```bash
tar -czf naechste_connector.tar.gz -C nextcloud-app \
  --exclude=vendor --exclude=tests --exclude='composer.*' --exclude=.gitignore \
  naechste_connector
```

The connector only ever replaces apps it installed itself; see its README for
the protocol and security rules.

### Downloads and App Store pre-checks

`POST /api/download` returns the app as `.zip` or `.tar.gz`, with a single
top folder named after the app id, which is the layout Nextcloud and the App
Store expect. The App Store checks run on the files and report what blocks
publishing, what to fix (placeholder author, missing screenshot or
changelog), and what only you can do: register the app id, sign the release
with your certificate and upload the `.tar.gz`.
`GET /api/appstore/name?appId=…` tells you whether the App Store already has
an app with that id.

### GitHub export

**Export to GitHub** creates a new repository in your account and pushes the
app as its first commit, with `info.xml` pointing at the new repository. To
turn it on, create a GitHub OAuth app with the callback URL
`<NEXT_PUBLIC_APP_URL>/api/github/callback` and set `GITHUB_CLIENT_ID`,
`GITHUB_CLIENT_SECRET` and `SESSION_SECRET` (32+ random characters). The
token is kept only in an encrypted, HTTP-only cookie for eight hours. Public
repositories ask for the `public_repo` scope; private ones for `repo`.

### Deploy to Vercel

1. Import the repository in Vercel and set the project's **Root Directory**
   to `apps/web`. `apps/web/vercel.json` installs the whole workspace and
   builds the packages before the web app.
2. Add the environment variables from `.env.example` (at least
   `OPENAI_API_KEY`, `FLY_API_TOKEN` and `NEXT_PUBLIC_APP_URL`).
3. Push the preview image once (`pnpm --filter @naechste/sandbox image:push`)
   so previews can start.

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
variable. Required: `OPENAI_API_KEY` and `FLY_API_TOKEN`. GitHub export is
optional and needs `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and
`SESSION_SECRET`. The connector needs nothing here: each Nextcloud has its own
key. `SANDBOX_ADMIN_PASSWORD` is only used by the local Docker Compose setup.

## Build steps

- [x] **Step 1:** monorepo foundation, environment config, docs
- [x] **Step 2:** generator: prompt → app spec → Nextcloud app files (PHP + Vue), validated with `php -l`, `info.xsd` and a frontend build; `POST /api/generate`
- [x] **Step 3:** sandbox: boot Nextcloud on Fly Machines, install the generated app, return a preview URL, auto-expire; `POST/GET/DELETE /api/preview`
- [x] **Step 4:** web: prompt UI, live generation progress, file browser and in-browser preview; `POST /api/generate/stream`
- [x] **Step 5:** connector app: install generated apps into your own Nextcloud
- [x] **Step 6:** download as zip or tar.gz, App Store pre-checks, GitHub export; `POST /api/download`, `/api/github/*`
- [ ] **Step 7:** polish, deploy to Vercel, demo video, write-up. Done so far: chat edits (“add a due date field”), CI on every push, connector unit tests, Vercel config, contributing guide, security policy and a write-up draft in `docs/WRITEUP.md`. Left: the hosted deploy and the demo video.

## Contributing

Issues and pull requests are welcome. Please open an issue first for larger
changes so we can agree on the approach.

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and checks, and
[SECURITY.md](SECURITY.md) to report a vulnerability privately.

## License

[AGPL-3.0-or-later](LICENSE), in line with the Nextcloud ecosystem.
