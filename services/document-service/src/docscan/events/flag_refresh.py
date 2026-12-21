"""Keeps the ``FlagStore`` current with admin-service's flag snapshot (API process and worker).

Same behaviour as libs/flags ``FlagSnapshotStore`` and the BFF: the store starts at the registry
defaults (and the environment's ``DOCUMENT_FLAGS_ENABLED``), every successful fetch replaces the
rules, and a failed fetch keeps the last good ones, so admin-service being down never switches a
flag off (or on). Evaluation never waits for the network.

Off unless ``ADMIN_URL``, ``FLAGS_TOKEN_URL`` and ``FLAGS_CLIENT_SECRET`` are set
(``build_flag_refresher`` returns None). One asyncio task polls every ``FLAGS_REFRESH_SECONDS``; the
blocking HTTP call runs in a worker thread that ends with the call, and ``stop`` cancels the task
and closes the HTTP client. Logs carry flag keys, the revision and the outcome only.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

import httpx
from anyio import to_thread

from docscan.clients.flag_snapshot import (
    ClientCredentials,
    ClientCredentialsToken,
    HttpSnapshotSource,
    SnapshotSource,
    SnapshotUnavailableError,
)
from docscan.config import Settings
from docscan.flags import FlagStore
from docscan.logs import ctx

log = logging.getLogger("docscan.flags")


class FlagRefresher:
    def __init__(
        self,
        store: FlagStore,
        source: SnapshotSource,
        interval_seconds: float,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
        close: Callable[[], None] = lambda: None,
    ):
        self._store, self._source, self._interval = store, source, interval_seconds
        self._sleep, self._close = sleep, close
        self._task: asyncio.Task[None] | None = None
        self._failing = False
        self._revision: object = None

    def refresh(self) -> bool:
        """One fetch: True when the store took a snapshot, False (store untouched) on failure."""
        try:
            snapshot = self._source.fetch()
        except SnapshotUnavailableError as exc:
            self._note_failure(str(exc))
            return False
        self._store.replace(snapshot)
        self._note_success(snapshot)
        return True

    def _note_failure(self, reason: str) -> None:
        if not self._failing:  # once per outage, not every interval
            log.warning(
                "flag snapshot not refreshed, keeping the last one", extra=ctx(reason=reason)
            )
        self._failing = True

    def _note_success(self, snapshot: dict[str, Any]) -> None:
        revision = snapshot.get("revision")
        if self._failing or revision != self._revision:
            log.info("flag snapshot refreshed", extra=ctx(revision=revision))
        self._failing, self._revision = False, revision

    async def _loop(self) -> None:
        while True:
            try:
                await to_thread.run_sync(self.refresh)
            except Exception as exc:  # an unexpected error must not end the polling
                self._note_failure(type(exc).__name__)
            await self._sleep(self._interval)

    def start(self) -> None:
        """Starts polling (needs a running event loop); a second call does nothing."""
        if self._task is None:
            self._task = asyncio.get_running_loop().create_task(self._loop())

    async def stop(self) -> None:
        """Stops polling and closes the HTTP client. Safe to call twice or without ``start``."""
        task, self._task = self._task, None
        if task is not None:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
        self._close()


def build_flag_refresher(
    settings: Settings,
    store: FlagStore,
    transport: httpx.BaseTransport | None = None,
    clock: Callable[[], float] = time.monotonic,
) -> FlagRefresher | None:
    """The refresher for the configured snapshot, or None when it is not configured."""
    if not settings.flags_snapshot_configured:
        return None
    http = httpx.Client(timeout=settings.flags_timeout_seconds, transport=transport)
    credentials = ClientCredentials(
        settings.flags_token_url.strip(), settings.flags_client_id, settings.flags_client_secret
    )
    tokens = ClientCredentialsToken(http, credentials, clock)
    source = HttpSnapshotSource(http, settings.flags_admin_url, tokens, settings.flags_environment)
    return FlagRefresher(store, source, settings.flags_refresh_seconds, close=http.close)
