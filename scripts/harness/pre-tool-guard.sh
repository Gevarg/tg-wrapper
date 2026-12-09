#!/usr/bin/env bash
set -euo pipefail

# Layer 2: PreToolUse safety, 152-FZ & MV3 guard
# Reads tool invocation JSON from stdin and outputs {"decision":"deny","reason":"..."} on violation, or {} on allow.

INPUT="$(cat || true)"

if [ -z "$INPUT" ]; then
  echo '{}'
  exit 0
fi

# Self-skip ONLY for file edit/write tools targeting compliance tests or harness scripts; NEVER skip run_command.
if ! echo "$INPUT" | grep -qiE '("run_command"|"(CommandLine|command)"[[:space:]]*:)'; then
  if echo "$INPUT" | grep -qiE '"(Path|path|file_path)"[[:space:]]*:[[:space:]]*"[^"]*(tests[/\\]+rf-compliance\.spec\.ts|scripts[/\\]+harness[/\\])[^"]*"'; then
    echo '{}'
    exit 0
  fi
fi

# 1. Block dangerous shell commands (any rm -rf / -fr variant or git push --force)
if echo "$INPUT" | grep -qE '(rm[[:space:]]+-[a-zA-Z]*([rR][a-zA-Z]*[fF]|[fF][a-zA-Z]*[rR])|rm[[:space:]]+-[rR][[:space:]]+-f|rm[[:space:]]+-f[[:space:]]+-[rR]|git[[:space:]]+push[[:space:]]+--force)'; then
  echo '{"decision":"deny","reason":"Нарушение политики безопасности: запрещённая shell-команда (rm -rf или git push --force)"}'
  exit 0
fi

# 2. Block 152-FZ / Art. 13.55 KoAP forbidden third-party trackers, fonts CDN, and foreign OAuth
FORBIDDEN_DOMAINS='(google-analytics\.com|googletagmanager\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|accounts\.google\.com/o/oauth2|connect\.facebook\.net|fbevents\.js)'
if echo "$INPUT" | grep -qE "$FORBIDDEN_DOMAINS"; then
  echo '{"decision":"deny","reason":"Нарушение политики 152-ФЗ / ст. 13.55 КоАП: запрещено подключение GA, GTM, Google Fonts CDN, Facebook Pixel или иностранного OAuth"}'
  exit 0
fi

# 3. Block unsafe dynamic JS execution (eval / new Function)
if echo "$INPUT" | grep -qE '([^a-zA-Z0-9_]eval\(|new[[:space:]]+Function\()'; then
  echo '{"decision":"deny","reason":"Нарушение политики безопасности: запрещено использование eval() или new Function()"}'
  exit 0
fi

# 4. Run gitleaks on staged files before git commit if installed
if echo "$INPUT" | grep -qE 'git[[:space:]]+commit' && command -v gitleaks >/dev/null 2>&1; then
  if ! gitleaks protect --staged --no-banner >/dev/null 2>&1; then
    echo '{"decision":"deny","reason":"Нарушение политики безопасности: gitleaks обнаружил секреты в staged файлах"}'
    exit 0
  fi
fi

echo '{}'
