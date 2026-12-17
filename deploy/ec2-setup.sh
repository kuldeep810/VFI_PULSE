#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 24.04 EC2 instance.
#   sudo bash ec2-setup.sh
# Installs Node.js 22, PM2, Nginx, Certbot; creates the "vfi" app user and /opt/vfi-pulse; enables the firewall.
set -euo pipefail

APP_USER=vfi
APP_DIR=/opt/vfi-pulse

if [[ $EUID -ne 0 ]]; then echo "Run with sudo"; exit 1; fi

echo "▸ System updates"
apt-get update -y
DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
apt-get install -y curl git nginx certbot python3-certbot-nginx ufw rsync

echo "▸ Node.js 22"
if ! command -v node >/dev/null || [[ "$(node -v)" != v22* ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
npm install -g pm2@latest

echo "▸ App user and folder"
id -u $APP_USER >/dev/null 2>&1 || useradd --create-home --shell /bin/bash $APP_USER
mkdir -p $APP_DIR/logs
chown -R $APP_USER:$APP_USER $APP_DIR
chmod 750 $APP_DIR

echo "▸ PM2 on boot + log rotation"
env PATH=$PATH:/usr/bin pm2 startup systemd -u $APP_USER --hp /home/$APP_USER
sudo -u $APP_USER pm2 install pm2-logrotate
sudo -u $APP_USER pm2 set pm2-logrotate:max_size 20M
sudo -u $APP_USER pm2 set pm2-logrotate:retain 14

echo "▸ Firewall"
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

echo "▸ Automatic security updates"
apt-get install -y unattended-upgrades
dpkg-reconfigure -f noninteractive unattended-upgrades

echo
echo "✔ Server ready. Next (from your computer): bash deploy/push-to-server.sh ubuntu@<IP> <key.pem>"
