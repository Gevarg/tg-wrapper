#!/usr/bin/env bash
set -euo pipefail

# Layer 2: Stop verification gate
# Checks post-edit error log and runs npm run verify:all before allowing agent completion.

INPUT="$(cat || true)"

# Prevent infinite continuation loops (max 2 retries)
COUNTER_FILE=".agents/.harness-stop-count"
mkdir -p .agents
COUNT=0
if [ -f "$COUNTER_FILE" ]; then
  COUNT="$(cat "$COUNTER_FILE" 2>/dev/null || echo 0)"
fi

if echo "$INPUT" | grep -q '"continuationActive"[[:space:]]*:[[:space:]]*true'; then
  COUNT=$((COUNT + 1))
  echo "$COUNT" > "$COUNTER_FILE"
  if [ "$COUNT" -gt 2 ]; then
    rm -f "$COUNTER_FILE"
    echo '{}'
    exit 0
  fi
else
  echo "0" > "$COUNTER_FILE"
fi

if [ ! -f "package.json" ] || [ ! -d "node_modules" ]; then
  echo '{}'
  exit 0
fi

ERRORS=""
LAST_ERRORS_LOG=".agents/.harness-last-errors.log"
if [ -s "$LAST_ERRORS_LOG" ]; then
  ERRORS="${ERRORS}post-edit-check errors present in ${LAST_ERRORS_LOG}; "
fi

if ! npm run verify:all >/dev/null 2>&1; then
  ERRORS="${ERRORS}npm run verify:all failed; "
fi

if [ -n "$ERRORS" ]; then
  ESCAPED_ERRORS="$(echo "$ERRORS" | sed 's/"/\\"/g')"
  echo "{\"decision\":\"continue\",\"reason\":\"Не пройдены проверки харнесса: ${ESCAPED_ERRORS}\"}"
  exit 0
fi

rm -f "$COUNTER_FILE"
echo '{}'
