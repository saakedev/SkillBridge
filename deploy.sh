#!/usr/bin/env bash
# Build the V1 web app and deploy it with the API and Firestore rules to
# Firebase. Run it by hand from the repo root; it never commits or pushes.
#
# Before the first run:
#   - firebase login, and select the project (see .firebaserc)
#   - functions/.env with GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and
#     SESSION_SECRET (see functions/.env.example)
#
# skillbridgev1.vercel.app deploys separately: Vercel builds main on push.
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -f functions/.env ]; then
  echo "functions/.env is missing. Copy functions/.env.example and fill it in." >&2
  exit 1
fi

npm ci
CI=false npm run build

(cd functions && npm ci && npm test)

firebase deploy --only hosting,functions,firestore:rules
