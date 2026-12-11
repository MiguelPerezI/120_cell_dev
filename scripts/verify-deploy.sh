#!/usr/bin/env bash
# Detect tampering of the deployed bundle on michelle.esfm.ipn.mx.
#
# Usage:
#   scripts/verify-deploy.sh record   # snapshot local dist/ hashes
#   scripts/verify-deploy.sh check    # fetch live URLs and diff against snapshot
#
# This script is local-only — it lives in scripts/ which is never copied to
# the server. It does not prevent attacks; it lets you notice them before
# pasting your PAT into a possibly-tampered page.

set -euo pipefail

REMOTE_BASE="${VERIFY_BASE:-https://michelle.esfm.ipn.mx/~miguel}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/dist"
CHECKSUMS="$ROOT/scripts/.deploy-checksums"

red()   { printf '\033[31m%s\033[0m\n' "$*"; }
green() { printf '\033[32m%s\033[0m\n' "$*"; }
dim()   { printf '\033[2m%s\033[0m\n' "$*"; }

# Files we care about: index.html, the hashed assets, .htaccess (if it
# leaked into a public listing — usually it won't, but worth checking).
collect_local() {
  if [ ! -d "$DIST" ]; then
    red "FAIL: $DIST does not exist. Run 'npm run build' first."
    exit 1
  fi
  cd "$DIST"
  # Find every regular file under dist/ except data/ (excluded from deploy).
  find . -type f \
    -not -path './data/*' \
    -not -name '*.map' \
    | sed 's|^\./||' | sort
}

cmd_record() {
  : > "$CHECKSUMS"
  local count=0
  while IFS= read -r path; do
    local hash
    hash="$(sha256sum "$DIST/$path" | awk '{print $1}')"
    printf '%s  %s\n' "$hash" "$path" >> "$CHECKSUMS"
    count=$((count + 1))
  done < <(collect_local)
  green "Recorded $count file hashes to $CHECKSUMS"
  dim "Compare with: scripts/verify-deploy.sh check"
}

cmd_check() {
  if [ ! -s "$CHECKSUMS" ]; then
    red "FAIL: no recorded checksums. Run 'scripts/verify-deploy.sh record' right after a deploy."
    exit 1
  fi
  local fail=0 pass=0
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    local expected path live_hash
    expected="${line%% *}"
    path="${line#*  }"
    live_hash="$(curl -fsSL "$REMOTE_BASE/$path" 2>/dev/null | sha256sum | awk '{print $1}' || echo MISSING)"
    if [ "$live_hash" = "$expected" ]; then
      pass=$((pass + 1))
      dim "ok    $path"
    else
      fail=$((fail + 1))
      red  "FAIL  $path"
      red  "      expected $expected"
      red  "      got      $live_hash"
    fi
  done < "$CHECKSUMS"

  echo
  if [ "$fail" -eq 0 ]; then
    green "All $pass file hashes match $REMOTE_BASE — bundle is unchanged since you recorded it."
  else
    red "$fail files differ from the recorded snapshot. Don't paste your PAT until you investigate."
    red "Possible causes: someone redeployed (you forgot to re-record) OR the bundle was tampered with."
    exit 2
  fi
}

usage() {
  cat <<EOF
Usage: scripts/verify-deploy.sh <record|check>

  record   snapshot hashes from local dist/ into scripts/.deploy-checksums
  check    fetch each file from $REMOTE_BASE and diff against the snapshot

Override the live base URL via VERIFY_BASE env var.
EOF
}

case "${1:-}" in
  record) cmd_record ;;
  check)  cmd_check ;;
  *)      usage; exit 1 ;;
esac
