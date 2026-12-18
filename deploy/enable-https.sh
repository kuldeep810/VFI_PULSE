#!/usr/bin/env bash
# Put VFI Pulse on its domain with a free Let's Encrypt HTTPS certificate that renews itself.
#   sudo bash /opt/vfi-pulse/deploy/enable-https.sh pulse.vfigroup.org [email-for-expiry-notices]
# Safe to run again. Needs: the domain's DNS A record pointing at this server, ports 80 + 443 open.
set -euo pipefail

DOMAIN=${1:?usage: enable-https.sh <domain> [email]}
EMAIL=${2:-}
APP_DIR=/opt/vfi-pulse
SITE=/etc/nginx/sites-available/vfi-pulse

[[ $EUID -eq 0 ]] || { echo "Run with sudo"; exit 1; }

echo "▸ Checking DNS"
MY_IP=$(curl -fsS -m 5 https://checkip.amazonaws.com | tr -d '[:space:]')
DNS_IP=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1 { print $1 }' || true)
if [[ "$DNS_IP" != "$MY_IP" ]]; then
  echo "✖ $DOMAIN points to '${DNS_IP:-nothing}', not this server ($MY_IP). Fix the DNS A record, wait a few minutes, retry."
  exit 1
fi

echo "▸ Nginx: serve $DOMAIN"
[[ -f $SITE ]] || { cp $APP_DIR/deploy/nginx.conf $SITE; ln -sf $SITE /etc/nginx/sites-enabled/vfi-pulse; rm -f /etc/nginx/sites-enabled/default; }
# Only the plain-HTTP block's name; Certbot adds the HTTPS block itself.
if ! grep -q "server_name $DOMAIN;" $SITE; then
  sed -i -E "0,/^\s*server_name .*;/s//  server_name $DOMAIN;/" $SITE
fi
nginx -t
systemctl reload nginx

echo "▸ Certificate (Let's Encrypt) + redirect HTTP → HTTPS"
if [[ -n $EMAIL ]]; then ACCOUNT=(-m "$EMAIL"); else ACCOUNT=(--register-unsafely-without-email); fi
certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --redirect --keep-until-expiring "${ACCOUNT[@]}"

echo "▸ Automatic renewal"
systemctl enable --now certbot.timer
mkdir -p /etc/letsencrypt/renewal-hooks/deploy
cat > /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh <<'HOOK'
#!/bin/sh
systemctl reload nginx
HOOK
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
certbot renew --dry-run --quiet --no-random-sleep-on-renew && echo "  renewal test passed"

echo "▸ App: new address + secure-only session cookies"
sed -i -E "s#^APP_URL=.*#APP_URL=https://$DOMAIN#; s#^COOKIE_SECURE=.*#COOKIE_SECURE=true#" $APP_DIR/.env
grep -q '^COOKIE_SECURE=' $APP_DIR/.env || echo 'COOKIE_SECURE=true' >> $APP_DIR/.env
sudo -iu vfi bash -c "cd $APP_DIR && pm2 restart vfi-pulse --update-env >/dev/null && pm2 save >/dev/null"

sleep 4
if curl -fsS "https://$DOMAIN/api/health" >/dev/null; then
  echo "✔ Live at https://$DOMAIN — certificate renews automatically (systemctl list-timers certbot.timer)"
else
  echo "✖ https://$DOMAIN/api/health failed — check: pm2 logs vfi-pulse --lines 50 ; sudo nginx -t"; exit 1
fi
