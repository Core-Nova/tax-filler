# The image behind `runs-on: ubuntu-latest` on the local Gitea runner (Y05). Built by scripts/vm-ci-runner.sh into the
# runner's own rootless Docker, never pushed (the local registry only holds images that run in the cluster).
# It holds what .github/workflows/ci.yml needs so a run does not download a toolchain: Node 22, JDK 21 (Temurin),
# Python 3 and the tools the scripts call (git, jq, curl, sudo), Tesseract, and the Docker CLI with compose and
# buildx (the daemon is the runner's, reached through the socket the runner mounts). pnpm, uv and Gradle come from the
# repository (corepack/pnpm/action-setup, setup-uv, gradlew).
# Node and Java are placed in the layout of the runner tool cache (/opt/hostedtoolcache), where actions/setup-node and
# actions/setup-java look first (folder x64 or arm64, the runner's processor); a version that is not there is downloaded by the action as on GitHub.
FROM ubuntu:24.04

ARG NODE_VERSION
ARG TEMURIN_VERSION
ENV DEBIAN_FRONTEND=noninteractive \
    RUNNER_TOOL_CACHE=/opt/hostedtoolcache \
    AGENT_TOOLSDIRECTORY=/opt/hostedtoolcache \
    NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/taxfiller-local-ca.crt

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl git jq sudo unzip xz-utils gnupg build-essential \
      python3 python3-venv python3-pip tesseract-ocr tesseract-ocr-eng \
 && install -m 0755 -d /etc/apt/keyrings \
 && curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc \
 && echo "deb [signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable" \
      > /etc/apt/sources.list.d/docker.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends docker-ce-cli docker-compose-plugin docker-buildx-plugin \
 && rm -rf /var/lib/apt/lists/*

# Node: the tarball is checked against the SHASUMS256.txt of the same release.
RUN set -eux; v="${NODE_VERSION:?}"; a="$(dpkg --print-architecture | sed s/amd64/x64/)"; t="node-v${v}-linux-${a}.tar.xz"; \
    curl -fsSLO "https://nodejs.org/dist/v${v}/${t}"; \
    curl -fsSL "https://nodejs.org/dist/v${v}/SHASUMS256.txt" | grep " ${t}\$" | sha256sum -c -; \
    d="${RUNNER_TOOL_CACHE}/node/${v}/${a}"; mkdir -p "$d"; tar -xJf "$t" -C "$d" --strip-components=1; \
    touch "${RUNNER_TOOL_CACHE}/node/${v}/${a}.complete"; rm "$t"; \
    ln -s "$d/bin/node" /usr/local/bin/node; ln -s "$d/bin/npm" /usr/local/bin/npm; \
    ln -s "$d/bin/npx" /usr/local/bin/npx; ln -s "$d/bin/corepack" /usr/local/bin/corepack

# Temurin JDK: the tarball is checked against the .sha256.txt of the release.
RUN set -eux; a="$(dpkg --print-architecture | sed s/amd64/x64/)"; ja="$(echo "$a" | sed s/arm64/aarch64/)"; \
    tv="${TEMURIN_VERSION:?}"; major="${tv%%.*}"; us="$(echo "$tv" | tr '+' '_')"; \
    base="https://github.com/adoptium/temurin${major}-binaries/releases/download/jdk-$(echo "$tv" | sed 's/+/%2B/')"; \
    t="OpenJDK${major}U-jdk_${ja}_linux_hotspot_${us}.tar.gz"; \
    curl -fsSLO "${base}/${t}"; curl -fsSL "${base}/${t}.sha256.txt" | sha256sum -c -; \
    d="${RUNNER_TOOL_CACHE}/Java_Temurin-Jdk_jdk/${tv%%+*}/${a}"; mkdir -p "$d"; tar -xzf "$t" -C "$d" --strip-components=1; \
    touch "${RUNNER_TOOL_CACHE}/Java_Temurin-Jdk_jdk/${tv%%+*}/${a}.complete"; rm "$t"; \
    ln -s "$d" /opt/java-home
ENV JAVA_HOME=/opt/java-home
ENV PATH="${JAVA_HOME}/bin:${PATH}"

# The local CA, so git, curl and Node trust https://git.taxfiller.localhost (the build context holds the file).
COPY local-ca.crt /usr/local/share/ca-certificates/taxfiller-local-ca.crt
RUN update-ca-certificates

# Tool caches live on the volume the runner mounts at /ci-cache (config.yaml.tpl sets the variables).
RUN mkdir -p /ci-cache /workspace
WORKDIR /workspace
