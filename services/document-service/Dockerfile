# syntax=docker/dockerfile:1
# Build context: the REPOSITORY ROOT. One image, two commands:
#   API:    python -m docscan.api      (default, port 8085)
#   worker: python -m docscan.worker   (override the command; no port)
#   docker build -f services/document-service/Dockerfile -t taxfiller/document-service:dev .
# Per-country scanner workers (CY14) are further targets of this file: only that country's OCR language data and rule
# pack templates, SCAN_COUNTRY set, the worker as command, no port. One target per country (BG today):
#   docker build -f services/document-service/Dockerfile --target worker-bg -t taxfiller/document-worker-bg:dev .
# The last stage (`runtime`) stays the default, so a build without --target is the all-purpose image as before.
FROM python:3.12-slim-bookworm AS build
ENV UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never UV_COMPILE_BYTECODE=1
WORKDIR /app
RUN pip install --no-cache-dir uv

# 1. Dependencies from the lock file: change rarely, so this layer stays cached.
#    zxing-cpp (barcodes, K09) is a manylinux_2_27 wheel (x86-64 and arm64): it links nothing outside glibc and
#    libstdc++, so the runtime stages need no extra apt package.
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

FROM python:3.12-slim-bookworm AS runtime-base
# Tesseract 5 is the OCR engine; the language data (bul, eng, osd) comes from ./tessdata, not from apt.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --gid 10001 app \
 && useradd --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app

# Worker for Bulgaria (CY14): bul, eng and osd only (the languages of the BG adapter, docscan_bg), the BG templates
# only. Another country is another copy of this block with its own languages (e.g. deu) and a Deployment named
# document-worker-<cc> (scripts/k8s-gen-overlays.mjs, SCAN_COUNTRIES).
FROM runtime-base AS worker-bg
COPY --from=build --chown=10001:10001 /app/.venv /app/.venv
COPY --from=build --chown=10001:10001 /app/src /app/src
COPY --from=build --chown=10001:10001 /app/pyproject.toml /app/uv.lock /app/
COPY --from=build --chown=10001:10001 /app/tessdata/bul.traineddata /app/tessdata/eng.traineddata /app/tessdata/osd.traineddata /app/tessdata/
COPY --from=build --chown=10001:10001 /app/rulepacks/BG /app/rulepacks/BG
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    TESSDATA_DIR=/app/tessdata \
    DOCSCAN_PACKS=/app/rulepacks \
    SCAN_COUNTRY=BG \
    METRICS_PORT=9102 \
    TMPDIR=/tmp
USER 10001:10001
EXPOSE 9102
CMD ["python", "-m", "docscan.worker"]

FROM runtime-base AS runtime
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
