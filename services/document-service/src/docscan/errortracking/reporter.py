"""OP01 (ADR 0005): reports unexpected errors of the API and the worker to GlitchTip.

Off unless ``ERROR_TRACKING_DSN`` is set (then no reporter object, no thread, no network call) and,
once on, only while the flag ``ops.error_reporting`` is on, asked at every report. ``report`` never
raises and never blocks: a failure to report cannot change a response or a job's outcome. Expected
errors (problems, validation, unreadable documents, rejected scans) never reach it.
"""

from __future__ import annotations

import logging
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Protocol

from docscan.errortracking.event import ErrorContext, build_event
from docscan.errortracking.scrub import ErrorScrubber, load_patterns
from docscan.errortracking.sender import StoreSender, Transport, http_transport, parse_dsn
from docscan.errortracking.settings import ErrorTrackingSettings

log = logging.getLogger("docscan.errortracking")


class ErrorReporter(Protocol):
    def report(self, error: BaseException, context: ErrorContext) -> None: ...


class NoReporter:
    """The default: nothing initialised, nothing sent."""

    def report(self, error: BaseException, context: ErrorContext) -> None:
        return None


NO_REPORTER = NoReporter()


class ScrubbingReporter:
    """Flag check, rate cap, event, scrub (dropped on failure), send (dropped on failure)."""

    def __init__(
        self,
        settings: ErrorTrackingSettings,
        scrubber: ErrorScrubber,
        sender: StoreSender,
        enabled: Callable[[], bool],
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._settings, self._scrubber, self._sender = settings, scrubber, sender
        self._enabled, self._clock = enabled, clock
        self._lock = threading.Lock()
        self._window_start, self._sent = 0.0, 0

    def report(self, error: BaseException, context: ErrorContext) -> None:
        try:
            if not self._enabled():
                return
            now = self._clock()
            if not self._within_rate(now):
                return self._drop("rate")
            body = self._scrubber.event(build_event(error, context, self._settings, now))
            if body is None:
                return self._drop("scrub")
            if not self._sender.send(body):
                self._drop("send")
        except Exception:
            self._drop("error")

    def _within_rate(self, now: float) -> bool:
        with self._lock:
            if now - self._window_start >= 60:
                self._window_start, self._sent = now, 0
            self._sent += 1
            return self._sent <= self._settings.max_per_minute

    @staticmethod
    def _drop(reason: str) -> None:
        log.warning("error report dropped", extra={"ctx": {"reason": reason}})


def build_reporter(
    settings: ErrorTrackingSettings,
    enabled: Callable[[], bool],
    transport: Transport = http_transport,
    clock: Callable[[], float] = time.time,
) -> ErrorReporter:
    """No DSN, a malformed DSN or unusable patterns: the no-op reporter."""
    dsn = parse_dsn(settings.dsn)
    if dsn is None:
        if settings.dsn:
            log.warning("error reporting off", extra={"ctx": {"reason": "dsn"}})
        return NO_REPORTER
    try:
        patterns = load_patterns(Path(settings.patterns_path) if settings.patterns_path else None)
        scrubber = ErrorScrubber(patterns)
    except Exception:
        log.warning("error reporting off", extra={"ctx": {"reason": "patterns"}})
        return NO_REPORTER
    sender = StoreSender(dsn, settings.timeout_ms / 1000, transport)
    return ScrubbingReporter(settings, scrubber, sender, enabled, clock)


_current: ErrorReporter = NO_REPORTER


def install(reporter: ErrorReporter) -> None:
    """Sets the reporter of this process (entry points and tests)."""
    global _current  # noqa: PLW0603
    _current = reporter


def report_error(error: BaseException, context: ErrorContext) -> None:
    """The hook the API's catch-all handler and the worker's job handlers call; never raises."""
    try:
        _current.report(error, context)
    except Exception:
        log.warning("error report dropped", extra={"ctx": {"reason": "error"}})
