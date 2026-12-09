#!/usr/bin/env bash
# Criteria (US-421, docs/railway.md), tests in railway.test.mjs, one per criterion:
# (1) docs/railway.md exists and holds the seven ## sections, exactly as written and in order;
# (2) it mentions /health, $PORT, Dockerfile and railway logs;
# (3) PORT, ORIGIN, DATABASE_URL and PGLITE_DATA_DIR each appear in backticks;
# (4) README.md links to docs/railway.md;
# (5) git diff against main touches only docs/railway.md, README.md and tests/acceptance/us-421/.
# Derived details (section contents, variables table, troubleshooting items) are tested too.
# Documentation only: this script reads files. No app start, no network, no Railway account.
set -uo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../../.."
HERE="$PWD/tests/acceptance/us-421"
node --test "$HERE/railway.test.mjs"
