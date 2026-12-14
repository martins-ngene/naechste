# Preview sandbox image

Nextcloud 35 (Apache, SQLite) with Nextcloud already installed, so a preview
machine only applies its own settings and the generated app at boot
(about 7 seconds on a `shared-cpu-1x` machine).

At boot, [`start.sh`](start.sh):

1. replaces the instance secret and sets the admin password from
   `NAECHSTE_ADMIN_PASSWORD` (random per preview),
2. points `trusted_domains` and the overwrite settings at `NAECHSTE_PUBLIC_HOST`,
3. extracts `/naechste/app.tar.gz` (written by the Machines API `files`
   config) into `custom_apps/$NAECHSTE_APP_ID` and enables it,
4. starts Apache and stops the machine after `NAECHSTE_TTL_MINUTES`.

[`apache/naechste-preview.conf`](apache/naechste-preview.conf) routes each
browser to its own machine with Fly's `fly-replay` header.

Build and push (amd64):

```bash
docker buildx build --platform linux/amd64 -t registry.fly.io/naechste-sandbox:nc35 --push packages/sandbox/image
```
