#!/bin/sh
# Checks a running Eventora container from the outside, as a visitor would see it.
#
#   sh deploy/smoke-test.sh https://eventora.onrender.com
#   sh deploy/smoke-test.sh http://localhost:8080
#
# It only reads pages and tries one wrong sign-in; it changes nothing. A free Render service
# that was asleep can take a few minutes to answer the first request, so it waits up to 10.
set -u

BASE="${1:?Usage: sh deploy/smoke-test.sh <address of the site>}"
BASE="${BASE%/}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
FAILED=0

pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; FAILED=1; }
warn() { printf 'WARN  %s\n' "$1"; }

# fetch <name> <path> [curl options...]: saves the status, headers and body as $WORK/<name>.*
fetch() {
  name="$1"; path="$2"; shift 2
  curl -sS --max-time 60 -o "$WORK/$name.body" -D "$WORK/$name.headers" -w '%{http_code}' "$@" "$BASE$path" \
    > "$WORK/$name.status" 2>"$WORK/$name.error" || true
}
status() { cat "$WORK/$1.status"; }
# header <name> <header>: the header's value (case-insensitive name), without the line ending.
header() { grep -i "^$2:" "$WORK/$1.headers" | tail -n 1 | cut -d: -f2- | sed 's/^ *//; s/\r$//'; }
has() { grep -q "$2" "$WORK/$1.body"; }

printf 'Checking %s\n' "$BASE"

# 1. The app is up (waits while a sleeping service starts).
tries=0
while :; do
  fetch health /actuator/health
  if [ "$(status health)" = 200 ] && has health '"UP"'; then
    pass "the server is up and its database answers (/actuator/health)"
    break
  fi
  tries=$((tries + 1))
  if [ "$tries" -ge 60 ]; then
    fail "/actuator/health did not say UP within 10 minutes (last status $(status health))"
    cat "$WORK/health.error" "$WORK/health.body" 2>/dev/null
    exit 1
  fi
  sleep 10
done

# 2. The home page is the app, with its security headers.
fetch home /
if [ "$(status home)" = 200 ] && has home '<ev-root'; then pass "the home page is the app"; else fail "the home page (status $(status home))"; fi
csp="$(header home Content-Security-Policy)"
case "$csp" in
  *"script-src 'self' 'sha256-"*"frame-ancestors 'none'"*) pass "the home page has the Content-Security-Policy" ;;
  *) fail "Content-Security-Policy is missing or incomplete: $csp" ;;
esac
[ "$(header home Cache-Control)" = no-cache ] && pass "the home page is checked again on each visit" || fail "home page Cache-Control: $(header home Cache-Control)"
[ "$(header home X-Content-Type-Options)" = nosniff ] && pass "X-Content-Type-Options: nosniff" || fail "X-Content-Type-Options is missing"
case "$BASE" in
  https://*)
    if [ -n "$(header home Strict-Transport-Security)" ]; then
      pass "HSTS is on (the app sees that visitors use https)"
    else
      warn "no Strict-Transport-Security header: the app doesn't trust the host's X-Forwarded-Proto (see DEPLOYMENT.md)"
    fi ;;
esac

# 3. A page of the app that isn't a file still opens the app.
fetch page /vendors
if [ "$(status page)" = 200 ] && has page '<ev-root'; then pass "an app page (/vendors) opens the app"; else fail "/vendors (status $(status page))"; fi

# 4. The app's main script is cached for a year; a missing file is a 404, not the app.
main="$(grep -o 'main-[A-Za-z0-9_-]*\.js' "$WORK/home.body" | head -n 1)"
if [ -n "$main" ]; then
  fetch main "/$main"
  case "$(header main Cache-Control)" in
    *immutable*) [ "$(status main)" = 200 ] && pass "/$main is served and kept for a year" || fail "/$main (status $(status main))" ;;
    *) fail "/$main Cache-Control: $(header main Cache-Control)" ;;
  esac
else
  fail "no main-*.js in the home page"
fi
fetch missing /chunk-NOSUCHFILE.js
[ "$(status missing)" = 404 ] && pass "a missing file is a 404" || fail "a missing file gave status $(status missing)"

# 5. The API answers, keeps its rules, and the API docs are off.
fetch api /api/home
if [ "$(status api)" = 200 ] && has api '"data"'; then pass "the API answers (/api/home)"; else fail "/api/home (status $(status api))"; fi
fetch admin /api/admin/stats
[ "$(status admin)" = 401 ] && pass "admin pages need a sign-in" || fail "/api/admin/stats gave status $(status admin), not 401"
fetch docs /v3/api-docs
[ "$(status docs)" = 404 ] && pass "the API docs are off" || fail "/v3/api-docs gave status $(status docs), not 404"
fetch login /api/auth/login -X POST -H 'Content-Type: application/json' \
  --data '{"email":"smoke-test@example.invalid","password":"not-the-password"}'
# 429 after a few runs in a row: the sign-in limit counts this test's wrong password too.
case "$(status login)" in
  401|429) pass "a wrong sign-in is refused" ;;
  *) fail "a wrong sign-in gave status $(status login), not 401" ;;
esac

if [ "$FAILED" = 0 ]; then
  printf 'All checks passed.\n'
else
  printf 'Some checks failed.\n'
  exit 1
fi
