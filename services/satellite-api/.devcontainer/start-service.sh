#!/usr/bin/env bash
# Starts the analysis API in the background so it survives the lifecycle hook.
cd "$(dirname "$0")/.."
# Shells opened with `gh codespace ssh` do not receive Codespaces secrets, so load the key from the
# codespace's secret store when it is missing. Without it the API rejects every analysis request.
SECRETS_FILE=/workspaces/.codespaces/shared/.env-secrets
if [ -z "${DAGAWIE_ANALYSIS_API_KEY:-}" ] && [ -f "$SECRETS_FILE" ]; then
  encoded=$(grep '^DAGAWIE_ANALYSIS_API_KEY=' "$SECRETS_FILE" | head -1 | cut -d= -f2-)
  if [ -n "$encoded" ]; then
    DAGAWIE_ANALYSIS_API_KEY=$(printf '%s' "$encoded" | base64 -d)
    export DAGAWIE_ANALYSIS_API_KEY
  fi
fi
if [ -z "${DAGAWIE_ANALYSIS_API_KEY:-}" ]; then
  echo "DAGAWIE_ANALYSIS_API_KEY is not available; refusing to start an unusable service" >&2
  exit 1
fi
if [ "${1:-}" = "--restart" ]; then
  pkill -f "^python -m uvicorn main:app" || true
  sleep 2
elif curl -fsS http://127.0.0.1:8080/healthz >/dev/null 2>&1; then
  echo "satellite-api already running"
  exit 0
fi
setsid nohup python -m uvicorn main:app --host 0.0.0.0 --port 8080 > /tmp/satellite-api.log 2>&1 < /dev/null &
for _ in $(seq 1 30); do
  curl -fsS http://127.0.0.1:8080/healthz >/dev/null 2>&1 && { echo "satellite-api started"; exit 0; }
  sleep 1
done
echo "satellite-api did not become healthy; see /tmp/satellite-api.log" >&2
exit 1
