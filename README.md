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
| `pnpm --filter @naechste/generator gen "<prompt>" --out ./out/<appId>` | Generates an app from a sentence and validates it. |

### How generation works

The language model never writes code. It writes an **app spec**: a small,
validated JSON description of the app (entities, typed fields, views, an
optional dashboard widget). Deterministic templates then turn that spec into
the app: `info.xml`, routes, entities and mappers, a migration, a service with
input validation, OCS API controllers scoped to the logged-in user, a Vue 3
frontend built with `@nextcloud/vue`, the icon, a README and the license.

Because every line of PHP comes from a reviewed template, the output always
has the same structure, passes `php -l` and Nextcloud's `info.xsd`, and
cannot contain code the model made up. Each generated app is checked before
it is returned:

- spec rules (app id, reserved names, table names, reachable views)
- `info.xml` against Nextcloud's App Store schema
- `php -l` on every PHP file (local PHP, or the `php:8.3-cli` Docker image)
- a full frontend build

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

### Environment

Configuration lives in `.env` (never committed). The web app validates it at
runtime, not at build time, and fails with a message naming each missing
variable. Required: `OPENAI_API_KEY`, `FLY_API_TOKEN`,
`SANDBOX_ADMIN_PASSWORD`, `CONNECTOR_SHARED_SECRET`.

## Build steps

- [x] **Step 1:** monorepo foundation, environment config, docs
- [x] **Step 2:** generator: prompt → app spec → Nextcloud app files (PHP + Vue), validated with `php -l`, `info.xsd` and a frontend build; `POST /api/generate`
- [ ] **Step 3:** sandbox: boot Nextcloud on Fly Machines, install the generated app, return a preview URL, auto-expire
- [ ] **Step 4:** web: prompt UI, live generation progress, file browser and in-browser preview
- [ ] **Step 5:** connector app: install generated apps into your own Nextcloud
- [ ] **Step 6:** download as zip, App Store pre-checks, GitHub export
- [ ] **Step 7:** polish, deploy to Vercel, demo video, write-up

## Contributing

Issues and pull requests are welcome. Please open an issue first for larger
changes so we can agree on the approach.

## License

[AGPL-3.0-or-later](LICENSE), in line with the Nextcloud ecosystem.
