#!/usr/bin/env bash
set -euo pipefail

: "${BASE_URL:?Set BASE_URL to the deployed app origin.}"

echo "Checking ${BASE_URL}/health"
curl --fail --silent --show-error "${BASE_URL}/health" >/dev/null

echo "Checking ${BASE_URL}/ready"
curl --fail --silent --show-error "${BASE_URL}/ready" >/dev/null

echo "Checking ${BASE_URL}/login"
curl --fail --silent --show-error "${BASE_URL}/login" | grep -q "TutorDesk"

echo "Smoke checks passed."
