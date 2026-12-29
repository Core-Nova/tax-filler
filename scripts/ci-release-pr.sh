#!/usr/bin/env bash
# Opens (or updates) the pull request that puts a release on an environment (S17, S18). Runs in GitHub Actions only:
#   scripts/ci-release-pr.sh <staging|prod> <release file>     env: GH_TOKEN; PR_NOTE (optional, added to the text)
# The branch starts from the newest main and holds deploy/k8s/releases/<env>.json and the overlays generated from it.
set -euo pipefail
ENV_NAME="${1:?environment}"
FILE="${2:?release file}"
case "$ENV_NAME" in staging | prod) ;; *)
  echo "usage: ci-release-pr.sh <staging|prod> <release file>" >&2
  exit 2
  ;;
esac
[ "${GITHUB_ACTIONS:-}" = true ] || {
  echo "this script pushes a branch and runs in GitHub Actions only" >&2
  exit 2
}

VERSION="$(jq -er .version "$FILE")"
BRANCH="release/$ENV_NAME-v$VERSION"
TITLE="release: $ENV_NAME runs v$VERSION"
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git fetch origin main
git checkout --force -B "$BRANCH" origin/main
cp "$FILE" "deploy/k8s/releases/$ENV_NAME.json"
pnpm k8s:gen
git add "deploy/k8s/releases/$ENV_NAME.json" deploy/k8s/overlays
if git diff --cached --quiet; then
  echo "$ENV_NAME already runs v$VERSION"
  exit 0
fi
git commit -m "$TITLE"
git push --force origin "$BRANCH"

BODY="$(mktemp)"
{
  echo "Puts the images of v$VERSION on $ENV_NAME, pinned by digest. Merging it is the release; Argo CD applies it."
  if [ -n "${PR_NOTE:-}" ]; then printf '\n%s\n' "$PR_NOTE"; fi
  printf '\nRollback: revert the merge commit.\n\n| Image | Build |\n| --- | --- |\n'
  jq -r '.images | to_entries[] | "| \(.key) | \(.value.tag) |"' "$FILE"
} >"$BODY"
if [ -n "$(gh pr list --head "$BRANCH" --state open --json number --jq '.[].number')" ]; then
  gh pr edit "$BRANCH" --title "$TITLE" --body-file "$BODY"
else
  gh pr create --base main --head "$BRANCH" --title "$TITLE" --body-file "$BODY"
fi
