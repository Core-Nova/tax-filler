"""The worker's Prometheus endpoint (CY14): the queue depth of its country, for KEDA or an alert.

``GET /metrics`` on ``METRICS_PORT`` (0 = off) answers in the Prometheus text format:

    docscan_scan_pending{country="BG"} 3

``docscan_scan_pending`` is the consumer's ``num_pending`` (not yet delivered) plus its
``num_ack_pending`` (delivered, being scanned): the jobs of that country still to be finished.
KEDA's ``prometheus`` scaler can scale ``document-worker-<cc>`` on it (``sum(docscan_scan_pending
{country="BG"})``); its ``nats-jetstream`` scaler reads the same numbers from the NATS monitoring
port with no worker endpoint. The figure holds counts only: no document, user or file name.
``docscan_scan_stopped_total{country,cause}`` counts scans the sandbox stopped (``timeout``,
``crash``) since the worker started, whether the job was tried again or not.
``docscan_case_documents_deleted_total`` counts the documents removed after a
``case.deleted`` (V33).
A failed read of NATS answers 503 so the scaler keeps the last replica count.
"""

from __future__ import annotations

import asyncio
import logging
import threading
from collections import Counter
from collections.abc import Awaitable, Callable

from docscan.config import Settings
from docscan.logs import ctx

log = logging.getLogger("docscan.events.metrics")

PENDING_HELP = (
    "# HELP docscan_scan_pending Scan jobs of this country not yet finished.\n"
    "# TYPE docscan_scan_pending gauge\n"
)


STOPPED_HELP = (
    "# HELP docscan_scan_stopped_total Scans stopped by the sandbox, by cause.\n"
    "# TYPE docscan_scan_stopped_total counter\n"
)
_stopped: Counter[str] = Counter()
_stopped_lock = threading.Lock()


def record_stop(cause: str) -> None:
    """Count one scan stopped by the sandbox (``timeout`` or ``crash``). Counts only."""
    with _stopped_lock:
        _stopped[cause] += 1


def stopped_counts() -> dict[str, int]:
    with _stopped_lock:
        return dict(_stopped)


CASE_HELP = (
    "# HELP docscan_case_documents_deleted_total Documents deleted because their case was.\n"
    "# TYPE docscan_case_documents_deleted_total counter\n"
)
_case_documents = 0


def record_case_documents(count: int) -> None:
    """V33: count the documents removed after a ``case.deleted``. A number only."""
    global _case_documents  # noqa: PLW0603 - a process-wide counter, like ``_stopped``
    with _stopped_lock:
        _case_documents += count


def render(country: str, pending: int) -> str:
    lines = [f'docscan_scan_pending{{country="{country}"}} {pending}\n']
    counts = stopped_counts()
    if counts:
        lines.append(STOPPED_HELP)
    for cause, n in sorted(counts.items()):
        lines.append(f'docscan_scan_stopped_total{{country="{country}",cause="{cause}"}} {n}\n')
    if _case_documents:
        lines.append(CASE_HELP + f"docscan_case_documents_deleted_total {_case_documents}\n")
    return PENDING_HELP + "".join(lines)


def _response(status: str, body: str) -> bytes:
    data = body.encode()
    head = (
        f"HTTP/1.1 {status}\r\nContent-Type: text/plain; version=0.0.4; charset=utf-8\r\n"
        f"Content-Length: {len(data)}\r\nConnection: close\r\n\r\n"
    )
    return head.encode() + data


async def answer(request_line: str, country: str, pending: Callable[[], Awaitable[int]]) -> bytes:
    """The HTTP response to one request line."""
    parts = request_line.split()
    if len(parts) < 2 or parts[0] != "GET" or parts[1].split("?")[0] != "/metrics":
        return _response("404 Not Found", "not found\n")
    try:
        return _response("200 OK", render(country, await pending()))
    except Exception as exc:  # NATS unreachable: no number is better than a wrong one
        log.error("metrics read failed", extra=ctx(error=type(exc).__name__))
        return _response("503 Service Unavailable", "unavailable\n")


class MetricsServer:
    """Serves ``/metrics`` for one worker until ``stop`` is set."""

    def __init__(self, settings: Settings, pending: Callable[[], Awaitable[int]]):
        self.settings, self.pending = settings, pending

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            line = await asyncio.wait_for(reader.readline(), timeout=5)
            writer.write(
                await answer(line.decode("latin-1"), self.settings.scan_country, self.pending)
            )
            await writer.drain()
        except (TimeoutError, ConnectionError):
            pass
        finally:
            writer.close()

    async def run(self, stop: asyncio.Event) -> None:
        server = await asyncio.start_server(self.handle, "0.0.0.0", self.settings.metrics_port)
        log.info("metrics endpoint up", extra=ctx(port=self.settings.metrics_port))
        async with server:
            await stop.wait()


async def serve_metrics(
    settings: Settings, pending: Callable[[], Awaitable[int]], stop: asyncio.Event
) -> None:
    if settings.metrics_port > 0:
        await MetricsServer(settings, pending).run(stop)
