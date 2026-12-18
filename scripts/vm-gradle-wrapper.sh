#!/usr/bin/env bash
# Generates the Gradle wrapper using a Gradle container, so Gradle need not be installed anywhere.
set -euo pipefail
R="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
docker run --rm -u "$(id -u):$(id -g)" -e GRADLE_USER_HOME=/tmp/gh -v "$R":/w -w /w gradle:8.10.2-jdk21 \
  gradle wrapper --gradle-version 8.10.2 --no-daemon -q
ls -la "$R/gradlew" "$R/gradle/wrapper"
