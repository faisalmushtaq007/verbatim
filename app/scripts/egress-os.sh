#!/usr/bin/env bash
# OS-level egress checks for the clinical edition on Linux (specs/001-offline-lockdown T054/T055, research §5).
#   scripts/egress-os.sh consult          consultation flow with no network at all (unshare -rn), under strace:
#                                         fails on any non-loopback connect, or a bind/listen off loopback
#   scripts/egress-os.sh setup            real first-run download of the smallest catalog models through a logging
#                                         resolver (dnsmasq): fails on any name outside src/shared/downloadHosts.ts
#   scripts/egress-os.sh soak <hours>     the app left running (idle, a fake consultation every 4 h) under strace and the
#                                         logging resolver; fails on any name outside the allowlist or any connect to an
#                                         address those names did not resolve to (SC-002)
# Needs: a clinical build (pnpm build:clinical), xvfb-run, strace, unshare; dnsmasq for setup and soak. Run from app/.
set -euo pipefail
cd "$(dirname "$0")/.."
mode=${1:-consult}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

allowed=$(node -e "
const s=require('fs').readFileSync('src/shared/downloadHosts.ts','utf8');
const l=n=>[...(s.match(new RegExp('export const '+n+'\\\\b[^=]*=\\\\s*\\\\[([^\\\\]]*)\\\\]'))?.[1]??'').matchAll(/'([^']+)'/g)].map(m=>m[1]);
console.log([...l('CATALOG_HOSTS'),...l('REDIRECT_HOSTS')].join(' '))")
echo "allowlisted hosts: $allowed"

# what strace records: enough to tell a real connection or send from Chromium's route lookups (egress-trace-check.mjs)
TRACE="trace=socket,connect,bind,listen,sendto,sendmsg,sendmmsg,write"
# no network at all: a new network namespace with only loopback, brought up as root inside it, then the test runs as
# this user again (Chromium refuses to run as root, and Playwright reaches Electron over loopback)
isolated() {
  local u g; u=$(id -u); g=$(id -g)
  unshare --user --map-root-user --net -- sh -c "ip link set lo up && exec unshare --user --map-user=$u --map-group=$g -- \"\$@\"" sh "$@"
}

start_resolver() {
  command -v dnsmasq >/dev/null || { echo "dnsmasq is needed for $mode"; exit 2; }
  dnsmasq --no-daemon --log-queries --log-facility="$work/dns.log" --listen-address=127.0.0.53 --port=53 --bind-interfaces \
    --no-resolv --server=1.1.1.1 --pid-file="$work/dnsmasq.pid" &
  echo "nameserver 127.0.0.53" > "$work/resolv.conf"
  sleep 1
}
check_dns() {
  local bad
  bad=$(grep -oE 'query\[[A-Z]+\] [^ ]+' "$work/dns.log" | awk '{print $2}' | sort -u | while read -r name; do
    ok=no; for h in $allowed; do [ "$name" = "$h" ] && ok=yes; done; [ "$ok" = no ] && echo "$name"; done || true)
  if [ -n "$bad" ]; then echo "FAIL: names outside the allowlist were looked up:"; echo "$bad"; exit 1; fi
  echo "ok: every name looked up is allowlisted"
}

case "$mode" in
  consult)
    # models are not needed: fake mode runs the whole consultation; no network exists inside the namespace
    # xvfb-run starts its display outside the namespace; its socket is a file, which the namespace still reaches
    VERBATIM_USER_DATA="$work/profile" xvfb-run -a bash -c "$(declare -f isolated); isolated strace -f -qq -e $TRACE -o '$work/trace.log' npx playwright test -c playwright.clinical.config.ts offlineFlow telehealth"
    node scripts/egress-trace-check.mjs "$work/trace.log"
    ;;
  setup)
    start_resolver
    # a real first run (no fake mode) with a fresh profile: it downloads what this runner's hardware picks (several GB)
    VERBATIM_USER_DATA="$work/profile" RES_OPTIONS="attempts:1" LOCALDOMAIN= \
      unshare -rm -- bash -c "mount --bind '$work/resolv.conf' /etc/resolv.conf && timeout 1800 xvfb-run -a ./node_modules/.bin/electron out/main/index.js" || true
    kill "$(cat "$work/dnsmasq.pid")" 2>/dev/null || true
    check_dns
    ;;
  soak)
    hours=${2:-48}
    start_resolver
    VERBATIM_USER_DATA="$work/profile" VERBATIM_FAKE=1 \
      unshare -rm -- bash -c "mount --bind '$work/resolv.conf' /etc/resolv.conf && strace -f -qq -e $TRACE -o '$work/trace.log' timeout ${hours}h xvfb-run -a ./node_modules/.bin/electron out/main/index.js" || true
    kill "$(cat "$work/dnsmasq.pid")" 2>/dev/null || true
    check_dns
    # anything sent off this computer must go to an address the allowlisted names resolved to
    resolved=$(grep -oE 'reply [^ ]+ is [0-9a-f.:]+' "$work/dns.log" | awk '{print $4}' | sort -u)
    if ! node scripts/egress-trace-check.mjs "$work/trace.log" > "$work/check.txt" 2>&1; then
      bad=$(grep -oE 'to [0-9a-f.:]+' "$work/check.txt" | awk '{print $2}' | sort -u | while read -r ip; do
        echo "$resolved" | grep -qx "$ip" || [ "$ip" = 127.0.0.53 ] || echo "$ip"; done)
      if [ -n "$bad" ]; then echo "FAIL: traffic to addresses outside the allowlist:"; echo "$bad"; exit 1; fi
    fi
    echo "ok: ${hours} h with connections only to allowlisted hosts"
    ;;
  *) echo "usage: $0 consult | setup | soak <hours>"; exit 2 ;;
esac
