"""Scans in a child process (K24): a file that makes pdfium, OpenCV or Tesseract hang or take all
the memory costs one child, not the worker.

``ScanSandbox.scan(data, filename, tax_year)`` takes what ``pipeline.scan`` takes and returns the
same result (it runs that function; the child is started with ``spawn``, so it works on Windows).
One child serves many scans (start-up is a few seconds of imports and template loading), one scan
at a time. The child is replaced after ``max_scans`` scans and after anything that is not a clean
answer.

* Wall-clock limit: no answer within ``timeout`` seconds, the child and everything below it (the
  Tesseract it started) is killed, and ``ScanTimeout`` is raised.
* Child that dies while scanning (segfault in a parser, killed for memory): ``ScanCrash``.
* Address-space limit (``RLIMIT_AS``), Linux only: allocating past it raises ``MemoryError`` in the
  child; that is reported as ``ScanCrash``, too. Elsewhere the container's limit is the only one.
* ``ScanKilled`` (both) is about the *file*; the worker rejects the document and does not retry.
  ``ScanSandboxError`` is about the *host* (child would not start, pipe broke when idle, shut
  down): the worker retries as it does for any infrastructure failure.

Nothing here logs a file name or content: ids and counts only (the worker adds the document id).
"""

from __future__ import annotations

import contextlib
import ctypes
import importlib
import logging
import multiprocessing
import multiprocessing.connection
import os
import signal
import subprocess
import sys
import threading
from multiprocessing.connection import Connection
from typing import Any

from .ocr import OcrError
from .pagepng import array_to_png
from .pipeline import ScanError, ScanResult

if sys.platform != "win32":
    import resource

log = logging.getLogger("docscan.sandbox")

DEFAULT_TARGET = "docscan.pipeline:scan"
# A 30-page scan takes 36 to 50 s on 1 to 12 CPUs and 202 s on 0.2 CPU (the worker pod's request).
DEFAULT_TIMEOUT_S = 600.0
# The same scan needs 3 to 4 GB of address space on 12 cores (0.75 GB resident; stacks count).
DEFAULT_MEMORY_LIMIT_MB = 8192
DEFAULT_MAX_SCANS = 50
START_TIMEOUT_S = 90.0
KILL_WAIT_S = 10.0
_M_ARENA_MAX = -8


class ScanKilled(Exception):
    """The scan of this file was stopped: do not try the file again."""

    reason = "killed"

    def __init__(self, message: str, exit_code: int | None = None):
        super().__init__(message)
        self.exit_code = exit_code


class ScanTimeout(ScanKilled):
    reason = "timeout"


class ScanCrash(ScanKilled):
    reason = "crash"


class ScanSandboxError(RuntimeError):
    """The scan could not be run for a reason that has nothing to do with the file."""


# ---------------------------------------------------------------------------------- child side
def _die_with_parent() -> None:
    """The worker is gone (even killed hard): end this child and, where there are groups, what it
    started. Runs as a daemon thread; a child waiting for work also ends on end-of-file."""
    parent = multiprocessing.parent_process()
    if parent is None:
        return
    multiprocessing.connection.wait([parent.sentinel])
    if sys.platform != "win32":
        with contextlib.suppress(OSError):
            os.killpg(os.getpgid(0), signal.SIGKILL)
    os._exit(1)


def _harden_child(memory_limit_bytes: int) -> None:
    """First thing in the child. Own session (so the whole group can be killed), no Ctrl-C of its
    own (the worker decides), ends with the worker, bounded memory. Linux does the most."""
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    threading.Thread(target=_die_with_parent, name="parent-watch", daemon=True).start()
    if sys.platform == "win32":
        return
    with contextlib.suppress(OSError):
        os.setsid()
    if not sys.platform.startswith("linux"):
        return
    with contextlib.suppress(Exception):  # glibc only; the limits still work without it
        # one malloc arena per thread would reserve gigabytes of address space
        ctypes.CDLL(None).mallopt(_M_ARENA_MAX, 2)
    if memory_limit_bytes > 0:
        resource.setrlimit(resource.RLIMIT_AS, (memory_limit_bytes, memory_limit_bytes))


def _load_target(target: str) -> Any:
    module_name, _, attr = target.partition(":")
    module = importlib.import_module(module_name)
    warm = getattr(module, "default_templates", None)  # the template set loads once, here
    if callable(warm):
        warm()
    return getattr(module, attr)


def _answer(
    fn: Any, data: bytes, filename: str, tax_year: int | None, barcodes: bool = False
) -> tuple[Any, ...]:
    try:
        options: dict[str, Any] = {} if tax_year is None else {"tax_year": tax_year}
        if barcodes:  # K09, flag document.barcodes: the worker decides, the child only obeys
            options["barcodes_enabled"] = True
        result = fn(data, filename, **options)
        return ("ok", _slim(result))
    except ScanError as exc:
        return ("scan_error", str(exc))
    except OcrError as exc:
        return ("ocr_error", str(exc))
    except MemoryError:
        return ("memory",)
    except Exception as exc:
        return ("error", type(exc).__name__)


def _slim(result: Any) -> Any:
    """Pages as PNG instead of arrays (a 30-page scan is 260 MB as arrays, a few MB as PNG): the
    worker only stores them. ``page_pngs`` are byte for byte what the worker would encode itself."""
    pages = getattr(result, "prepared_pages", None)
    if pages:
        result.page_pngs = [array_to_png(p) for p in pages]
        result.prepared_pages = []
    return result


def _child_main(conn: Connection, target: str, memory_limit_bytes: int) -> None:
    _harden_child(memory_limit_bytes)
    try:
        fn = _load_target(target)
    except Exception as exc:
        conn.send(("failed", type(exc).__name__))
        return
    conn.send(("ready",))
    while True:
        try:
            msg = conn.recv()
        except (EOFError, OSError):
            return
        if msg is None:
            return
        reply = _answer(fn, msg[0], msg[1], msg[2], msg[3] if len(msg) > 3 else False)
        try:
            conn.send(reply)
        except MemoryError:
            conn.send(("memory",))
        if reply[0] in {"memory", "error"}:
            return  # not a clean answer: the parent starts a fresh child


# --------------------------------------------------------------------------------- parent side
def kill_tree(proc: Any) -> None:
    """Kill the child and everything it started. Safe to call twice."""
    pid = proc.pid
    if pid is not None:
        if sys.platform == "win32":
            with contextlib.suppress(Exception):
                subprocess.run(
                    ["taskkill", "/PID", str(pid), "/T", "/F"],
                    capture_output=True,
                    check=False,
                    timeout=KILL_WAIT_S,
                )
        else:
            with contextlib.suppress(ProcessLookupError, PermissionError):
                os.killpg(pid, signal.SIGKILL)  # the child is its own group leader
    with contextlib.suppress(Exception):
        proc.kill()
    proc.join(KILL_WAIT_S)


class ScanSandbox:
    """A reusable child process that runs ``target`` (``pipeline.scan``) one file at a time."""

    def __init__(
        self,
        timeout: float = DEFAULT_TIMEOUT_S,
        memory_limit_mb: int = DEFAULT_MEMORY_LIMIT_MB,
        max_scans: int = DEFAULT_MAX_SCANS,
        target: str = DEFAULT_TARGET,
        start_timeout: float = START_TIMEOUT_S,
    ):
        self.timeout = timeout
        self.memory_limit_bytes = memory_limit_mb * 1024 * 1024
        self.max_scans = max_scans
        self.target = target
        self.start_timeout = start_timeout
        self._ctx = multiprocessing.get_context("spawn")
        self._lock = threading.Lock()
        self._proc: Any = None
        self._conn: Connection | None = None
        self._served = 0
        self._closed = False
        self.started = 0  # children started so far (tests and logs)

    # ------------------------------------------------------------------ public
    def start(self) -> None:
        """Start the child now (the worker does it at start-up so the first scan is not slow)."""
        with self._lock:
            self._ensure_child()

    @property
    def pid(self) -> int | None:
        return self._proc.pid if self._proc is not None else None

    def scan(
        self,
        data: bytes,
        filename: str = "",
        tax_year: int | None = None,
        barcodes_enabled: bool = False,
    ) -> ScanResult:
        with self._lock:
            conn = self._ensure_child()
            try:
                reply = self._exchange(conn, (data, filename, tax_year, barcodes_enabled))
            except ScanKilled:
                self._discard()
                raise
            return self._result(reply)

    def close(self) -> None:
        """Stop the child and anything it started. The next ``scan`` raises ``ScanSandboxError``."""
        self._closed = True
        proc = self._proc
        if proc is not None:
            kill_tree(proc)  # without the lock: a scan in progress then sees the child gone
        with self._lock:
            self._discard()

    # ------------------------------------------------------------------ child life
    def _ensure_child(self) -> Connection:
        if self._closed:
            raise ScanSandboxError("scan sandbox is closed")
        if self._proc is not None and self._unusable():
            log.info("scan child replaced", extra={"ctx": {"scans": self._served}})
            self._discard()
        if self._proc is None:
            self._spawn()
        assert self._conn is not None
        return self._conn

    def _unusable(self) -> bool:
        """Worn out, dead, or with something to say while idle (end-of-file of a dead child)."""
        if self._served >= self.max_scans or not self._proc.is_alive():
            return True
        try:
            return self._conn.poll(0)
        except (EOFError, OSError):
            return True

    def _spawn(self) -> None:
        parent, child = self._ctx.Pipe(duplex=True)
        proc = self._ctx.Process(
            target=_child_main,
            args=(child, self.target, self.memory_limit_bytes),
            name="docscan-scan",
            daemon=True,
        )
        proc.start()
        child.close()  # only then does the parent see end-of-file when the child dies
        self._proc, self._conn, self._served = proc, parent, 0
        self.started += 1
        try:
            ok = parent.poll(self.start_timeout) and parent.recv() == ("ready",)
        except (EOFError, OSError):
            ok = False
        if not ok:
            self._discard()
            raise ScanSandboxError("scan child did not start")

    def _discard(self) -> None:
        proc, conn = self._proc, self._conn
        self._proc = self._conn = None
        if conn is not None:
            with contextlib.suppress(OSError):
                conn.close()
        if proc is not None:
            kill_tree(proc)
            with contextlib.suppress(Exception):
                proc.close()

    # ------------------------------------------------------------------ one scan
    def _exchange(self, conn: Connection, job: tuple[bytes, str, int | None]) -> tuple[Any, ...]:
        try:
            conn.send(job)
            if not conn.poll(self.timeout):
                raise ScanTimeout(f"no answer within {self.timeout:g} s")
            reply = conn.recv()
        except (EOFError, OSError) as exc:
            raise self._crash() from exc
        self._served += 1
        if reply[0] == "memory":
            raise ScanCrash("scan used more memory than allowed")
        if reply[0] == "error":
            self._discard()  # the child ends itself after an unexpected exception
        return reply

    def _crash(self) -> Exception:
        if self._closed:
            return ScanSandboxError("scan sandbox was closed during a scan")
        proc = self._proc
        proc.join(2)  # an exit code needs the child to be gone
        return ScanCrash("scan child ended without an answer", proc.exitcode)

    @staticmethod
    def _result(reply: tuple[Any, ...]) -> ScanResult:
        kind = reply[0]
        if kind == "ok":
            return reply[1]
        if kind == "scan_error":
            raise ScanError(reply[1])
        if kind == "ocr_error":
            raise OcrError(reply[1])
        raise ScanSandboxError(f"scan failed in the child ({reply[1] if len(reply) > 1 else kind})")
