#!/usr/bin/env bash
# Runs on the VM runner before the first step of every job (ACTIONS_RUNNER_HOOK_JOB_STARTED, S16); a non-zero exit fails
# the job. Second line of defence: the repository settings already keep fork pull requests off self-hosted runners.
# Allowed: jobs of our repository, started by a push, a schedule, a person or another workflow, on main or a v* tag.
set -euo pipefail
REPOSITORY=Core-Nova/tax-filler

refuse() {
  echo "::error::refused by the VM runner: $1"
  exit 1
}

[ "${GITHUB_REPOSITORY:-}" = "$REPOSITORY" ] || refuse "repository ${GITHUB_REPOSITORY:-unknown}"
case "${GITHUB_EVENT_NAME:-}" in
push | schedule | workflow_dispatch) ;;
workflow_run)
  # the triggering run must be of this repository (not a fork) and not of a pull request
  node -e '
    const { workflow_run: run } = JSON.parse(require("fs").readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    const ours = run.head_repository.full_name === process.argv[1] && !run.event.startsWith("pull_request");
    process.exit(ours ? 0 : 1);
  ' "$REPOSITORY" 2>/dev/null || refuse "started by a run of a fork or a pull request"
  ;;
*) refuse "event ${GITHUB_EVENT_NAME:-unknown}" ;;
esac
case "${GITHUB_REF:-}" in
refs/heads/main | refs/tags/v*) ;;
*) refuse "ref ${GITHUB_REF:-unknown}" ;;
esac
echo "accepted: $GITHUB_EVENT_NAME on $GITHUB_REF"
