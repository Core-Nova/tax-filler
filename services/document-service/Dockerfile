# syntax=docker/dockerfile:1
# Build context: the REPOSITORY ROOT. One image, two commands:
#   API:    python -m docscan.api      (default, port 8085)
#   worker: python -m docscan.worker   (override the command; no port)
#   docker build -f services/document-service/Dockerfile -t taxfiller/document-service:dev .
FROM python:3.12-slim-bookworm AS build
ENV UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never UV_COMPILE_BYTECODE=1
WORKDIR /app
RUN pip install --no-cache-dir uv

# 1. Dependencies from the lock file: change rarely, so this layer stays cached.
COPY services/document-service/pyproject.toml services/document-service/uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project

# 2. The package (installed editable: src/ stays at /app/src, with tessdata/ beside it, which is where docscan looks
#    for it).
COPY services/document-service/src ./src
COPY services/document-service/tessdata ./tessdata
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev

# 3. The scanner templates come from the rule packs (CY13): only <CC>/<YYYY>/templates/ of each pack is kept (no
#    rules, no history snapshots), in /app/rulepacks, which DOCSCAN_PACKS names below.
COPY services/tax-engine/src/main/resources/rulepacks /tmp/rulepacks
RUN set -eu; cd /tmp/rulepacks; \
    for t in */[0-9][0-9][0-9][0-9]/templates; do \
      [ -d "$t" ] || continue; mkdir -p "/app/rulepacks/$t"; cp -R "$t/." "/app/rulepacks/$t/"; \
    done; \
    test -n "$(ls /app/rulepacks)"; rm -rf /tmp/rulepacks

FROM python:3.12-slim-bookworm AS runtime
# Tesseract 5 is the OCR engine; the language data (bul, eng, osd) comes from ./tessdata, not from apt.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --gid 10001 app \
 && useradd --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app
COPY --from=build --chown=10001:10001 /app /app
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    TESSDATA_DIR=/app/tessdata \
    DOCSCAN_PACKS=/app/rulepacks \
    TMPDIR=/tmp \
    PORT=8085
USER 10001:10001
EXPOSE 8085
CMD ["python", "-m", "docscan.api"]
