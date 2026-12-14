#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! fly auth whoami >/dev/null 2>&1; then
  echo "Fly CLI is not authenticated. Run: fly auth login" >&2
  exit 1
fi

if [[ ! -f fly.toml ]]; then
  echo "fly.toml is missing." >&2
  exit 1
fi

npm run format:check
npm run lint
npm run typecheck
npm test
npm run build

fly deploy --remote-only
