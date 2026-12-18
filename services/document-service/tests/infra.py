"""Optional infrastructure for the tests marked ``infra``: PostgreSQL, S3 and NATS as the service
reads them (environment with the local-development defaults of ``docscan.config.Settings``).

``unreachable()`` probes the TCP ports once per run (a test module names what it needs in
``NEEDS``). The conftest of ``tests/integration`` and ``tests/contract`` skips their tests with that
reason when something is down, so the default ``uv run pytest`` stays green on a machine without
``pnpm infra:up`` and runs them when it is up.
"""

from __future__ import annotations

import functools
import socket
from urllib.parse import urlparse

from docscan.config import Settings


def _postgres_port(dsn: str) -> tuple[str, int]:
    parts = dict(p.split("=", 1) for p in dsn.split() if "=" in p)
    return parts.get("host", "localhost"), int(parts.get("port", "5432"))


def _targets(s: Settings) -> dict[str, tuple[str, int]]:
    nats = urlparse(s.nats_url)
    s3 = urlparse(s.s3_endpoint)
    return {
        "PostgreSQL": _postgres_port(s.database_url),
        "NATS": (nats.hostname or "localhost", nats.port or 4222),
        "S3": (s3.hostname or "localhost", s3.port or (443 if s3.scheme == "https" else 80)),
    }


def _open(address: tuple[str, int]) -> bool:
    try:
        with socket.create_connection(address, timeout=1.5):
            return True
    except OSError:
        return False


ALL = ("PostgreSQL", "NATS", "S3")


@functools.cache
def unreachable(needs: tuple[str, ...] = ALL) -> str:
    """Empty when the named services accept connections; else a skip reason naming those down."""
    targets = _targets(Settings())
    down = [name for name in needs if not _open(targets[name])]
    return f"needs {', '.join(down)} (pnpm infra:up)" if down else ""
