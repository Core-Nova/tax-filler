# syntax=docker/dockerfile:1
# Build context: the REPOSITORY ROOT.
#   docker build -f services/submission-service/Dockerfile -t taxfiller/submission-service:dev .
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src

# 1. Gradle wrapper and build logic: change rarely, so the Gradle download stays cached.
COPY gradlew settings.gradle.kts ./
COPY gradle ./gradle
COPY buildSrc ./buildSrc
# the convention plugin reads the coverage minimums from here (TP03)
COPY docs/engineering/service-types.yaml ./docs/engineering/service-types.yaml
RUN sed -i 's/\r$//' gradlew && chmod +x gradlew && ./gradlew --version

# 2. Shared libraries (every service may depend on them), the country adapters and this service only.
#    settings.gradle.kts also includes the other services; Gradle 8 tolerates their
#    missing directories (deprecation warning only), so they are deliberately not copied.
COPY libs ./libs
# CY15: the country adapters print the return; the packs' headers and messages (texts of the PDF) are bundled at build
COPY jurisdictions ./jurisdictions
COPY services/tax-engine/src/main/resources/rulepacks ./services/tax-engine/src/main/resources/rulepacks
COPY contracts/events/versions.yaml ./contracts/events/versions.yaml
COPY flags ./flags
COPY services/submission-service ./services/submission-service

RUN --mount=type=cache,target=/root/.gradle \
    ./gradlew :services:submission-service:bootJar -x test --no-daemon \
 && cp "$(ls services/submission-service/build/libs/*.jar | grep -v -- -plain.jar)" /tmp/app.jar

FROM eclipse-temurin:21-jre AS runtime
# The base image is republished seldom: take the fixed system packages now; pebble is a tool of the base nothing here runs.
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends \
 && rm -rf /var/lib/apt/lists/* /usr/bin/pebble
RUN groupadd --gid 10001 app \
 && useradd --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app
COPY --from=build --chown=10001:10001 /tmp/app.jar /app/app.jar
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError" \
    SERVER_PORT=8089
USER 10001:10001
EXPOSE 8089
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
