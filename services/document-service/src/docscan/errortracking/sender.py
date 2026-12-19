"""A minimal sender of Sentry ``store`` events to GlitchTip (ADR 0005, point 3).

No SDK, so nothing is collected that the reporter did not put into the event. Talks only to the
host of the configured DSN: no proxy, no redirects, a short timeout; a failure drops the event.
"""

from __future__ import annotations

import http.client
import logging
import queue
import threading
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urlsplit

log = logging.getLogger("docscan.errortracking")

SDK_NAME = "taxfiller.document-service"
SDK_VERSION = "1"
QUEUE_SIZE = 50

# (url, headers, body, timeout seconds) -> accepted
Transport = Callable[[str, dict[str, str], bytes, float], bool]


@dataclass(frozen=True)
class Dsn:
    base: str
    public_key: str
    project_id: str

    @property
    def store_url(self) -> str:
        return f"{self.base}/api/{self.project_id}/store/"


def parse_dsn(raw: str) -> Dsn | None:
    """``http(s)://<key>@<host>[:port][/<path>]/<project id>``; None when empty or malformed."""
    text = raw.strip()
    if not text:
        return None
    try:
        parts = urlsplit(text)
        segments = [s for s in parts.path.split("/") if s]
        project = segments.pop() if segments else ""
        if parts.scheme not in ("http", "https") or not parts.username or not parts.hostname:
            return None
        if not project.isdigit():
            return None
        path = "/" + "/".join(segments) if segments else ""
        return Dsn(
            f"{parts.scheme}://{parts.netloc.rsplit('@', 1)[-1]}{path}", parts.username, project
        )
    except ValueError:
        return None


def http_transport(url: str, headers: dict[str, str], body: bytes, timeout: float) -> bool:
    """POST over http.client: no proxy, no redirect, one connection; any failure is False."""
    parts = urlsplit(url)
    connect = http.client.HTTPSConnection if parts.scheme == "https" else http.client.HTTPConnection
    try:
        conn = connect(parts.netloc, timeout=timeout)
        try:
            conn.request("POST", parts.path, body=body, headers=headers)
            response = conn.getresponse()
            response.read()
            return 200 <= response.status < 300
        finally:
            conn.close()
    except (OSError, http.client.HTTPException, ValueError):
        return False


class StoreSender:
    """Posts events from one background thread through a bounded queue (a full queue drops)."""

    def __init__(self, dsn: Dsn, timeout_seconds: float, transport: Transport = http_transport):
        self._dsn, self._timeout, self._transport = dsn, timeout_seconds, transport
        self._queue: queue.Queue[bytes] = queue.Queue(maxsize=QUEUE_SIZE)
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None

    def send(self, body: str) -> bool:
        """Queues the event; False when the queue is full."""
        self._ensure_thread()
        try:
            self._queue.put_nowait(body.encode("utf-8"))
        except queue.Full:
            return False
        return True

    def flush(self) -> None:
        """Waits until everything queued was handled (tests and shutdown)."""
        self._queue.join()

    def _ensure_thread(self) -> None:
        with self._lock:
            if self._thread is None:
                self._thread = threading.Thread(target=self._run, name="error-sender", daemon=True)
                self._thread.start()

    def _headers(self) -> dict[str, str]:
        return {
            "content-type": "application/json",
            "x-sentry-auth": (
                f"Sentry sentry_version=7, sentry_client={SDK_NAME}/{SDK_VERSION}, "
                f"sentry_key={self._dsn.public_key}"
            ),
        }

    def _run(self) -> None:
        while True:
            body = self._queue.get()
            try:
                if not self._transport(self._dsn.store_url, self._headers(), body, self._timeout):
                    log.warning("error report dropped", extra={"ctx": {"reason": "send"}})
            except Exception:
                log.warning("error report dropped", extra={"ctx": {"reason": "send"}})
            finally:
                self._queue.task_done()
