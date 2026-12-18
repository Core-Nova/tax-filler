# Image of the weekly e-mail sandbox check (U14). Build from the repository root:
#   docker build -f scripts/mail-sandbox-check/Dockerfile -t localhost:5000/taxfiller/mail-sandbox-check:dev .
# One script, no dependencies. Runs as the non-root user 10001 of the other images.
FROM node:22-alpine
WORKDIR /app
COPY scripts/mail-sandbox-check.mjs ./mail-sandbox-check.mjs
USER 10001:10001
CMD ["node", "/app/mail-sandbox-check.mjs"]
