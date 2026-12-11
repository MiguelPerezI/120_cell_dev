#!/usr/bin/env bash
set -euo pipefail

REMOTE="${DEPLOY_REMOTE:-miguel@michelle.esfm.ipn.mx}"
REMOTE_DIR="${DEPLOY_DIR:-public_html}"
SSH_OPTS="-o StrictHostKeyChecking=accept-new"

cd "$(dirname "$0")/.."

npm run build

# Wipe everything inside ~/public_html so each deploy is reproducible.
# The directory itself is preserved (Apache UserDir requires it to exist).
ssh $SSH_OPTS "$REMOTE" \
  "mkdir -p \"$REMOTE_DIR\" && find \"$REMOTE_DIR\" -mindepth 1 -delete"

# Topology JSON is inlined into the JS bundle at build time, so dist/data/ is
# dead weight on the server. Drop it to save quota.
rsync -avz --delete-after \
  -e "ssh $SSH_OPTS" \
  --exclude='.git*' \
  --exclude='data/' \
  ./dist/ "${REMOTE}:${REMOTE_DIR}/"

echo
echo "Deployed to https://${REMOTE#*@}/~${REMOTE%%@*}/"
