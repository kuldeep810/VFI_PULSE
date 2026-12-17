#!/usr/bin/env bash
# Copy the code from this computer to the EC2 server (no git hosting needed).
#   bash deploy/push-to-server.sh ubuntu@<ELASTIC_IP> ~/.ssh/vfi-pulse.pem
# Uploads to ~/vfi-pulse-release, then installs into /opt/vfi-pulse (owned by the "vfi" user).
# The server's .env, node_modules, logs and local data are never overwritten or deleted.
set -euo pipefail
TARGET=${1:?usage: push-to-server.sh ubuntu@HOST /path/to/key.pem}
KEY=${2:?usage: push-to-server.sh ubuntu@HOST /path/to/key.pem}
cd "$(dirname "$0")/.."

EXCLUDES=(--exclude node_modules --exclude dist --exclude .env --exclude uploads --exclude .data --exclude logs --exclude .git --exclude .DS_Store)

echo "▸ Uploading"
rsync -az --delete "${EXCLUDES[@]}" -e "ssh -i $KEY" ./ "$TARGET:vfi-pulse-release/"

echo "▸ Installing into /opt/vfi-pulse"
ssh -i "$KEY" "$TARGET" "sudo rsync -a --delete ${EXCLUDES[*]} ~/vfi-pulse-release/ /opt/vfi-pulse/ && sudo chown -R vfi:vfi /opt/vfi-pulse"

echo "✔ Code installed. To build and restart, run:"
echo "    ssh -i $KEY $TARGET \"sudo -iu vfi bash -c 'cd /opt/vfi-pulse && bash deploy/deploy.sh'\""
