#!/usr/bin/env bash
# Checks the tools inside the Ubuntu WSL 2 virtual machine.
# Run from Windows:  wsl -d Ubuntu-24.04 -- bash -c "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-check.sh | bash"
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
