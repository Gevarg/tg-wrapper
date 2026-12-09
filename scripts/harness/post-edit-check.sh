#!/usr/bin/env bash
set -euo pipefail

# Layer 2: PostToolUse format & static audit (tsc --noEmit + eslint)
# Writes errors to .agents/.harness-last-errors.log ONLY on failure, clears it on success, and always returns {}.

mkdir -p .agents
LOG_FILE=".agents/.harness-last-errors.log"

if [ -f "package.json" ] && [ -d "node_modules" ]; then
  HAS_ERROR=0
  ERR_BUF=""

  if ! TYPECHECK_OUT="$(npm run typecheck 2>&1)"; then
    HAS_ERROR=1
    ERR_BUF="${ERR_BUF}${TYPECHECK_OUT}"$'\n'"[post-edit-check] TypeScript check failed"$'\n'
  fi

  if ! LINT_OUT="$(npm run lint 2>&1)"; then
    HAS_ERROR=1
    ERR_BUF="${ERR_BUF}${LINT_OUT}"$'\n'"[post-edit-check] ESLint check failed"$'\n'
  fi

  if [ "$HAS_ERROR" -eq 1 ]; then
    printf '%s' "$ERR_BUF" > "$LOG_FILE"
  else
    rm -f "$LOG_FILE"
  fi
else
  rm -f "$LOG_FILE"
fi

echo '{}'
