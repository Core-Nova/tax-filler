"""Structured JSON logging with request id and actor. Field values and OCR text are never logged:
callers log ids, keys, counts and timings only."""

from __future__ import annotations

import contextvars
import json
import logging
import sys
from datetime import UTC, datetime

request_id_var: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "request_id", default=None
)
actor_var: contextvars.ContextVar[str | None] = contextvars.ContextVar("actor", default=None)


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        out = {
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
            "requestId": request_id_var.get(),
            "actor": actor_var.get(),
        }
        out.update(getattr(record, "ctx", {}))
        if record.exc_info and record.exc_info[0] is not None:
            # exception type and location only: messages can embed document content
            out["error"] = record.exc_info[0].__name__
            tb = record.exc_info[2]
            while tb is not None and tb.tb_next is not None:
                tb = tb.tb_next
            if tb is not None:
                out["errorAt"] = f"{tb.tb_frame.f_code.co_filename}:{tb.tb_lineno}"
        return json.dumps(out, ensure_ascii=False)


def configure(level: str = "INFO") -> None:
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers[:] = [handler]
    root.setLevel(level)
    # pdfminer logs parsed PDF tokens (document text) at DEBUG: never let that through
    for noisy in (
        "botocore", "boto3", "urllib3", "nats", "httpx", "httpcore",
        "pdfminer", "pdfplumber", "PIL", "fontTools", "multipart",
    ):  # fmt: skip
        logging.getLogger(noisy).setLevel(logging.WARNING)


def ctx(**kw: object) -> dict[str, dict[str, object]]:
    """``log.info("msg", extra=ctx(documentId=...))``"""
    return {"ctx": kw}
