#!/usr/bin/env bash
# Q09 chaos: undoes every fault the chaos suite may have left: Deployments scaled to 0 and the database network delay.
# Safe to run any time and as often as you like (the chaos driver runs it before and after the suite).
#   pnpm vm vm-chaos-restore.sh
set -uo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
rc=0
tr -d '\r' < "$REPO/scripts/vm-chaos-db.sh" | bash -s -- restore || rc=1
tr -d '\r' < "$REPO/scripts/vm-chaos-service.sh" | bash -s -- restore-all || rc=1
exit "$rc"
