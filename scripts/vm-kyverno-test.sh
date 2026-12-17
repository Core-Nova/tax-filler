#!/usr/bin/env bash
# Y11: `kyverno test` (CLI in a container, pinned version) over deploy/platform/kyverno/tests: good and bad pods for
# every cluster policy, in the Enforce namespace (taxfiller-prod, policy <name>-enforce), the Audit namespace
# (taxfiller-dev, policy <name>) and outside the scope (kube-system). Nothing touches a cluster.
#   pnpm vm vm-kyverno-test.sh          or   pnpm k8s:policy:test
set -euo pipefail
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
KYVERNO_CLI="${KYVERNO_CLI:-reg.kyverno.io/kyverno/kyverno-cli:v1.20.0}"
docker run --rm -v "$REPO/deploy/platform/kyverno:/kyverno:ro" "$KYVERNO_CLI" test /kyverno/tests
