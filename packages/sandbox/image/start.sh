#!/bin/sh
# Boots one preview: applies this machine's settings, installs the generated
# app, then runs Apache until the TTL runs out.
set -eu

cd "$NEXTCLOUD_ROOT"
occ() { runuser -u www-data -- php occ "$@"; }
log() { echo "[naechste] $*"; }

: "${NAECHSTE_ADMIN_PASSWORD:?NAECHSTE_ADMIN_PASSWORD is required}"
: "${NAECHSTE_PUBLIC_HOST:?NAECHSTE_PUBLIC_HOST is required}"
TTL_MINUTES="${NAECHSTE_TTL_MINUTES:-30}"
SCHEME="${NAECHSTE_PUBLIC_SCHEME:-https}"
# Read by the Apache routing rules (apache/naechste-preview.conf).
export NAECHSTE_PUBLIC_ORIGIN="$SCHEME://$NAECHSTE_PUBLIC_HOST"
export NAECHSTE_COOKIE_DOMAIN="${NAECHSTE_PUBLIC_HOST%%:*}"
APP_ARCHIVE=/naechste/app.tar.gz

# Stop the machine when the TTL is reached; with auto_destroy, Fly then
# deletes it. Apache takes over this shell's PID ($$) with the exec below.
MAIN_PID=$$
( sleep $((TTL_MINUTES * 60)); log "TTL of ${TTL_MINUTES} minutes reached, shutting down"; kill -TERM "$MAIN_PID" ) &

log "configuring"
# Secrets baked into the image are shared by every preview; replace them.
occ config:system:set secret --value="$(head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9')" >/dev/null
OC_PASS="$NAECHSTE_ADMIN_PASSWORD" runuser -u www-data -- php occ user:resetpassword --password-from-env admin >/dev/null
occ config:system:set trusted_domains 0 --value="$NAECHSTE_PUBLIC_HOST" >/dev/null
occ config:system:set trusted_domains 1 --value=localhost >/dev/null
occ config:system:set overwrite.cli.url --value="$NAECHSTE_PUBLIC_ORIGIN" >/dev/null
occ config:system:set overwriteprotocol --value="$SCHEME" >/dev/null
occ config:system:set trusted_proxies 0 --value=172.16.0.0/12 >/dev/null
occ config:system:set forwarded_for_headers 0 --value=HTTP_FLY_CLIENT_IP >/dev/null

if [ -f "$APP_ARCHIVE" ]; then
	: "${NAECHSTE_APP_ID:?NAECHSTE_APP_ID is required with an app archive}"
	case "$NAECHSTE_APP_ID" in
		*[!a-z0-9_]* | "") log "invalid app id"; exit 1 ;;
	esac
	log "installing $NAECHSTE_APP_ID"
	mkdir -p "custom_apps/$NAECHSTE_APP_ID"
	tar -xzf "$APP_ARCHIVE" -C "custom_apps/$NAECHSTE_APP_ID" --no-same-owner
	chown -R www-data:www-data "custom_apps/$NAECHSTE_APP_ID"
	occ app:enable "$NAECHSTE_APP_ID"
	occ config:system:set defaultapp --value="$NAECHSTE_APP_ID" >/dev/null
fi

log "ready"
exec apache2-foreground
