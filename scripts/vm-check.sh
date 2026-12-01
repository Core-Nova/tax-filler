#!/usr/bin/env bash
# Checks the tools on the Linux host (WSL 2 VM, OrbStack or Lima machine, or Linux itself).
# Run (any OS):  pnpm vm vm-check.sh
echo "user: $(whoami)"
echo "docker service: $(systemctl is-active docker)"
docker --version
docker compose version
java -version 2>&1 | head -1
python3 --version
git --version
tesseract --version 2>&1 | head -1
echo "ocr languages: $(tesseract --list-langs | tail -n +2 | paste -sd, -)"
docker run --rm hello-world 2>&1 | grep -i "hello from docker" || echo "DOCKER-RUN-FAILED"
echo "postgres image: $(docker run --rm postgres:16-alpine postgres --version 2>&1 | tail -1)"
echo "disk: $(df -h / | tail -1)"
