# naechste_connector

The Nächste connector is a small Nextcloud app. Once it is installed in your
own Nextcloud, the Nächste web app can install the apps you generate straight
into that Nextcloud, with one click.

## Install

1. Copy this folder into your Nextcloud's `custom_apps` folder (the folder
   name must stay `naechste_connector`), then enable it:

   ```bash
   cp -r nextcloud-app/naechste_connector /var/www/html/custom_apps/
   sudo -u www-data php occ app:enable naechste_connector
   ```

   With the local Docker Compose setup in `dev/`, the connector is already
   mounted; run `docker compose exec -u www-data nextcloud php occ app:enable naechste_connector`.

2. As an admin, open **Administration settings > Additional settings >
   Nächste Connector**. Copy the **Nextcloud URL** and the **Connector key**.

3. In Nächste, generate an app, open **Install to my Nextcloud**, paste both
   values and press **Install**.

## How it works

The browser that runs Nächste sends the generated app straight to your
Nextcloud, so the connector also works for a Nextcloud that is only reachable
on your own network (for example `http://localhost:8080`). The Nächste server
never sees your key or your Nextcloud.

```
POST /index.php/apps/naechste_connector/api/v1/install
X-Naechste-Timestamp: <unix seconds>
X-Naechste-Nonce: <16-64 random characters>
X-Naechste-Signature: hex(HMAC-SHA256(key, timestamp + "\n" + nonce + "\n" + body))
Content-Type: application/json

{ "appId": "leave_desk", "files": [{ "path": "appinfo/info.xml", "contents": "..." }] }
```

`GET /index.php/apps/naechste_connector/api/v1/status`, signed the same way
with an empty body, tests the URL and key.

Security rules:

- Requests without a valid signature are refused and throttled by
  Nextcloud's brute-force protection. Signatures expire after five minutes
  and each nonce works once (when Nextcloud has a memory cache configured).
- No session or cookie is used, so the cross-origin API cannot be abused
  through a logged-in browser.
- The connector only replaces apps it installed itself. Shipped apps, App
  Store apps and any other app already on disk are refused with `409`.
- File paths are checked (no `..`, no absolute paths, no backslashes), an app
  is at most 500 files and 4 MB, and `appinfo/info.xml` must carry the same id.
- Generating a new key in the settings immediately invalidates the old one.

Installing an app means running its PHP code on your server. Nächste renders
every PHP file from reviewed templates, but treat the key like an admin
password all the same.

The connector uses Nextcloud's `OC\Installer` to install new apps, the same
class `occ app:enable` uses, because no public API installs an app from disk.

## Development

The unit tests cover request signatures (valid, tampered, replayed, expired,
wrong key, malformed headers) and the installer (new install, update,
ownership, shipped apps, unsafe paths, bad payloads, size limit, failed
install). They run against Nextcloud's public API package, with a small stub
for `OC\Installer`:

```bash
cd nextcloud-app/naechste_connector
composer install
composer test
```

Package the app without the development files:

```bash
tar -czf naechste_connector.tar.gz -C nextcloud-app \
  --exclude=vendor --exclude=tests --exclude='composer.*' --exclude=.gitignore \
  naechste_connector
```
