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
* No network, no other programs (P08): an audit hook in the child refuses socket connects, binds,
  sends and name lookups, and starting any program but Tesseract (``ChildConfig.programs``). A
  parser bug that is made to run code finds no way out but the pipe to the worker.
* Own scratch directory (P08): the child's ``TMPDIR`` is a private directory the worker made for it,
  emptied after every scan and removed with the child; the container's root file system is
  read-only. No core files (``RLIMIT_CORE`` 0: a core would hold the document) and no file past
  ``FILE_SIZE_LIMIT`` (``RLIMIT_FSIZE``), Linux only.
* Decoders hold the header limits (``upload_check.limit_decoders``): Pillow raises past the pixel
  cap, OpenCV's reader has the same cap.
* ``ScanKilled`` (both) is about the *file*; the worker rejects the document and does not retry.
  ``ScanSandboxError`` is about the *host* (child would not start, pipe broke when idle, shut
  down): the worker retries as it does for any infrastructure failure.

Nothing here logs a file name or content: ids and counts only (the worker adds the document id).
"""

from __future__ import annotations

import contextlib
import ctypes
import logging
import multiprocessing
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
from pathlib import Path
from typing import Any, Protocol, Self

from docscan.pipeline.engine import ScanError, ScanResult
from docscan.pipeline.ocr import OcrError
from docscan.pipeline.sandbox_child import PROGRAMS, ChildConfig, child_main

log = logging.getLogger("docscan.pipeline.sandbox")

DEFAULT_TARGET = "docscan.pipeline.engine:scan_upload"
# data, file name, tax year, barcodes on, document types to skip: the arguments of the target
ScanJob = tuple[bytes, str, int | None, bool, frozenset[str]]
# A 30-page scan takes 36 to 50 s on 1 to 12 CPUs and 202 s on 0.2 CPU (the worker pod's request).
DEFAULT_TIMEOUT_S = 600.0
# The same scan needs 3 to 4 GB of address space on 12 cores (0.75 GB resident; stacks count).
DEFAULT_MEMORY_LIMIT_MB = 8192
DEFAULT_MAX_SCANS = 50
START_TIMEOUT_S = 90.0
KILL_WAIT_S = 10.0
MAX_PATH = 260


class ScanKilled(Exception):
    """The scan of this file was stopped: do not try the file again."""

    reason = "killed"

    def __init__(self, message: str, exit_code: int | None = None):
        super().__init__(message)
        self.exit_code = exit_code


class ScanTimeout(ScanKilled):
    reason = "timeout"

    @classmethod
    def no_answer(cls, seconds: float) -> Self:
        return cls(f"no answer within {seconds:g} s")


class ScanCrash(ScanKilled):
    reason = "crash"

    @classmethod
    def out_of_memory(cls) -> Self:
        return cls("scan used more memory than allowed")


class Channel(Protocol):
    """The parent's end of the pipe to the child (a ``Connection``, a ``PipeConnection`` on
    Windows)."""

    def send(self, obj: Any) -> None: ...
    def recv(self) -> Any: ...
    def poll(self, timeout: float | None = 0.0) -> bool: ...
    def close(self) -> None: ...


class ScanSandboxError(RuntimeError):
    """The scan could not be run for a reason that has nothing to do with the file."""

    @classmethod
    def closed(cls) -> Self:
        return cls("scan sandbox is closed")

    @classmethod
    def child_did_not_start(cls) -> Self:
        return cls("scan child did not start")

    @classmethod
    def child_failed(cls, detail: object) -> Self:
        return cls(f"scan failed in the child ({detail})")


# --------------------------------------------------------------------------------- parent side
def _system_directory() -> str | None:
    """Windows' system directory as the OS reports it (not from the environment or PATH)."""
    if sys.platform != "win32":
        return None
    buf = ctypes.create_unicode_buffer(MAX_PATH)
    size = ctypes.windll.kernel32.GetSystemDirectoryW(buf, MAX_PATH)
    return buf.value if 0 < size < MAX_PATH else None


def _taskkill_tree(pid: int) -> None:
    """Windows: ``taskkill /T /F`` by its absolute path in the system directory (no PATH lookup,
    nothing from the environment); the only variable argument is the child's process id."""
    system = _system_directory()
    if not system:
        return  # proc.kill() below still ends the child itself
    taskkill = str(Path(system, "taskkill.exe"))
    with contextlib.suppress(Exception):
        subprocess.run(
            [taskkill, "/PID", str(int(pid)), "/T", "/F"],
            capture_output=True,
            check=False,
            timeout=KILL_WAIT_S,
        )


def kill_tree(proc: Any) -> None:
    """Kill the child and everything it started. Safe to call twice."""
    pid = proc.pid
    if pid is not None:
        if sys.platform == "win32":
            _taskkill_tree(pid)
        else:
            with contextlib.suppress(ProcessLookupError, PermissionError):
                os.killpg(pid, signal.SIGKILL)  # the child is its own group leader
    with contextlib.suppress(Exception):
        proc.kill()
    proc.join(KILL_WAIT_S)


class ScanSandbox:
    """A reusable child process that runs ``target`` (``scan_upload``) one file at a time."""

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
        self._conn: Channel | None = None
        self._served = 0
        self._closed = False
        self._scratch: str | None = None
        self.started = 0  # children started so far (tests and logs)
        self.programs = PROGRAMS  # programs the child may start (tests add the Python they use)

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
        skip_types: frozenset[str] = frozenset(),
    ) -> ScanResult:
        with self._lock:
            conn = self._ensure_child()
            try:
                reply = self._exchange(
                    conn, (data, filename, tax_year, barcodes_enabled, skip_types)
                )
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
    def _ensure_child(self) -> Channel:
        if self._closed:
            raise ScanSandboxError.closed()
        if self._proc is not None and self._unusable():
            log.info("scan child replaced", extra={"ctx": {"scans": self._served}})
            self._discard()
        if self._proc is None:
            self._spawn()
        assert self._conn is not None
        return self._conn

    def _unusable(self) -> bool:
        """Worn out, dead, or with something to say while idle (end-of-file of a dead child)."""
        conn = self._conn
        if conn is None or self._served >= self.max_scans or not self._proc.is_alive():
            return True
        try:
            return conn.poll(0)
        except (EOFError, OSError):
            return True

    def _spawn(self) -> None:
        parent, child = self._ctx.Pipe(duplex=True)
        self._scratch = tempfile.mkdtemp(prefix="docscan-scan-")
        config = ChildConfig(self.memory_limit_bytes, self._scratch, tuple(self.programs))
        proc = self._ctx.Process(
            target=child_main,
            args=(child, self.target, config),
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
            raise ScanSandboxError.child_did_not_start()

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
        scratch, self._scratch = self._scratch, None
        if scratch is not None:
            shutil.rmtree(scratch, ignore_errors=True)

    # ------------------------------------------------------------------ one scan
    def _exchange(self, conn: Channel, job: ScanJob) -> tuple[Any, ...]:
        try:
            conn.send(job)
            if not conn.poll(self.timeout):
                raise ScanTimeout.no_answer(self.timeout)
            reply: tuple[Any, ...] = conn.recv()
        except (EOFError, OSError) as exc:
            raise self._crash() from exc
        self._served += 1
        if reply[0] == "memory":
            raise ScanCrash.out_of_memory()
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
            result: ScanResult = reply[1]
            return result
        if kind == "scan_error":
            raise ScanError(reply[1])
        if kind == "ocr_error":
            raise OcrError(reply[1])
        raise ScanSandboxError.child_failed(reply[1] if len(reply) > 1 else kind)
