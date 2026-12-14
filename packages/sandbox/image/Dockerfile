# Nächste preview sandbox: Nextcloud 35 with SQLite, installed at build time
# so a preview machine only has to apply its own settings and the app.
#
# Build for Fly.io (amd64):
#   docker buildx build --platform linux/amd64 -t registry.fly.io/<app>:<tag> --push .
FROM nextcloud:35.0.4-apache

ENV NEXTCLOUD_ROOT=/usr/src/nextcloud

# /var/www/html is a VOLUME in the base image, so changes made to it during
# the build are discarded. Serve Nextcloud from /usr/src/nextcloud, where the
# base image unpacked it, and only hand the writable folders to www-data
# (copying or chowning the whole tree would double the image size).
RUN set -eux; \
    mkdir -p "$NEXTCLOUD_ROOT/data" "$NEXTCLOUD_ROOT/custom_apps"; \
    chown -R www-data:www-data "$NEXTCLOUD_ROOT/config" "$NEXTCLOUD_ROOT/data" "$NEXTCLOUD_ROOT/custom_apps"; \
    chown www-data:www-data "$NEXTCLOUD_ROOT/.htaccess" "$NEXTCLOUD_ROOT/.user.ini"; \
    sed -i "s#/var/www/html#$NEXTCLOUD_ROOT#" /etc/apache2/sites-available/000-default.conf

COPY config/apps.config.php "$NEXTCLOUD_ROOT/config/apps.config.php"
RUN chown www-data:www-data "$NEXTCLOUD_ROOT/config/apps.config.php"

# Install with a throwaway password; every machine sets its own at boot.
RUN set -eux; \
    cd "$NEXTCLOUD_ROOT"; \
    runuser -u www-data -- php occ maintenance:install \
        --database sqlite \
        --admin-user admin \
        --admin-pass "$(head -c 24 /dev/urandom | base64)" \
        --data-dir "$NEXTCLOUD_ROOT/data"; \
    occ() { runuser -u www-data -- php occ "$@"; }; \
    occ config:system:set skeletondirectory --value=''; \
    occ config:system:set templatedirectory --value=''; \
    occ config:system:set appstoreenabled --value=false --type=boolean; \
    occ config:system:set has_internet_connection --value=false --type=boolean; \
    occ config:system:set check_for_working_wellknown_setup --value=false --type=boolean; \
    occ config:system:set updatechecker --value=false --type=boolean; \
    occ config:system:set upgrade.disable-web --value=true --type=boolean; \
    occ config:system:set knowledgebaseenabled --value=false --type=boolean; \
    for app in firstrunwizard nextcloud_announcements recommendations survey_client \
               support updatenotification weather_status photos activity \
               circles federation sharebymail systemtags privacy app_api; do \
        occ app:disable "$app" || true; \
    done; \
    occ background:cron

# Rewrite rules are not inherited by virtual hosts, so include the routing
# rules inside the default vhost.
COPY apache/naechste-preview.conf /etc/apache2/naechste-preview.conf
RUN sed -i 's#</VirtualHost>#\tInclude /etc/apache2/naechste-preview.conf\n</VirtualHost>#' /etc/apache2/sites-available/000-default.conf
COPY start.sh /naechste/start.sh
RUN chmod +x /naechste/start.sh

EXPOSE 80
ENTRYPOINT ["/naechste/start.sh"]
