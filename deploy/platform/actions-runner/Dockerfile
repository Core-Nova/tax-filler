# The image behind `runs-on: taxfiller-vm` (S16): the GitHub runner plus what the smoke, Playwright, k6 and ZAP jobs call.
# Built and pushed to the local registry by `scripts/vm-k8s-actions-runner.sh --image`; never pushed to GHCR.
# Every base is a multi-platform digest (amd64 and arm64). The Playwright version must equal the one in pnpm-lock.yaml
# (a test compares them), else the browsers in the image are not the ones the tests ask for.
# GitHub stops giving jobs to a runner that is too old, so raise the runner version about monthly (README, "Upgrade").
FROM ghcr.io/actions/actions-runner:2.339.1@sha256:c42d2486c3e48af611257202bf1616cceaa916d5b56d5a1c84a5a138d206e84f AS runner

FROM docker.io/grafana/k6:2.4.0@sha256:d41bb79cd8de5a7ad619b53570e3712633e8bff0937010a5c6c57a4747e7a276 AS k6

# the same digest as scripts/vm-zap-baseline.sh (stable, 2.17.1)
FROM ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c AS zap

FROM mcr.microsoft.com/playwright:v1.65.1-noble@sha256:1507cbfc550a63a6b7396791ca4f00df17beb56342d2447b3f106c306f525579

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl git jq unzip xz-utils libicu74 libkrb5-3 liblttng-ust1t64 \
      openjdk-17-jre-headless python3 python3-pip python3-yaml \
 && rm -rf /var/lib/apt/lists/* \
 && pip3 install --break-system-packages --no-cache-dir zaproxy==0.6.0

COPY --from=k6 /usr/bin/k6 /usr/local/bin/k6
COPY --from=zap --chown=1001:1001 /zap /zap
COPY --from=runner --chown=1001:1001 /home/runner /home/runner
# zap-baseline.py writes its reports to /zap/wrk and starts zap.sh itself when IS_CONTAINERIZED is set
RUN mkdir -p /zap/wrk /home/runner/_work && chown 1001:1001 /zap/wrk /home/runner /home/runner/_work \
 && ln -s /zap/zap-baseline.py /usr/local/bin/zap-baseline.py

ENV HOME=/home/runner \
    IS_CONTAINERIZED=true \
    ZAP_PATH=/zap/zap.sh \
    RUNNER_MANUALLY_TRAP_SIG=1 \
    ACTIONS_RUNNER_PRINT_LOG_TO_STDOUT=1
WORKDIR /home/runner
USER 1001:1001
