"""The child side of the scan sandbox (``pipeline.sandbox``): hardening, the audit hook that keeps
the network and other programs away, and the loop that runs one scan per message. Runs only in
the child process the worker starts with ``spawn``."""

from __future__ import annotations

import contextlib
import ctypes
import importlib
import multiprocessing
import multiprocessing.connection
import os
import shutil
import signal
import sys
import tempfile
import threading
from dataclasses import dataclass
from multiprocessing.connection import Connection
from typing import Any

from docscan.pipeline.engine import ScanError
from docscan.pipeline.ocr import OcrError
from docscan.pipeline.pagepng import array_to_png
from docscan.pipeline.upload_check import limit_decoders

if sys.platform != "win32":
    import resource

_M_ARENA_MAX = -8
FILE_SIZE_LIMIT = 256 * 1024 * 1024  # the worker pod's /tmp is 256 MiB
PROGRAMS = ("tesseract",)
_NETWORK_EVENTS = frozenset(
    {
        "socket.connect",
        "socket.bind",
        "socket.sendto",
        "socket.sendmsg",
        "socket.getaddrinfo",
        "socket.gethostbyname",
        "socket.gethostbyaddr",
    }
)
_EXEC_EVENTS = frozenset({"os.system", "os.exec", "os.posix_spawn", "os.spawn", "os.startfile"})


@dataclass(frozen=True)
class ChildConfig:
    """What the child needs to harden itself (picklable for ``spawn``)."""

    memory_limit_bytes: int
    scratch: str
    programs: tuple[str, ...] = PROGRAMS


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


def _harden_child(config: ChildConfig) -> None:
    """First thing in the child. Own session (so the whole group can be killed), no Ctrl-C of its
    own (the worker decides), ends with the worker, bounded memory, own scratch directory, decoder
    limits. Linux does the most."""
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    threading.Thread(target=_die_with_parent, name="parent-watch", daemon=True).start()
    _use_scratch(config.scratch)
    limit_decoders()
    if sys.platform == "win32":
        return
    with contextlib.suppress(OSError):
        os.setsid()
    _linux_limits(config.memory_limit_bytes)


def _linux_limits(limit: int) -> None:
    """No core files, no file past ``FILE_SIZE_LIMIT``, at most ``limit`` bytes of address space
    (0: no limit). Linux only; elsewhere nothing."""
    if sys.platform.startswith("linux"):
        with contextlib.suppress(Exception):  # glibc only; the limits still work without it
            # one malloc arena per thread would reserve gigabytes of address space
            ctypes.CDLL(None).mallopt(_M_ARENA_MAX, 2)
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
        resource.setrlimit(resource.RLIMIT_FSIZE, (FILE_SIZE_LIMIT, FILE_SIZE_LIMIT))
        if limit > 0:
            resource.setrlimit(resource.RLIMIT_AS, (limit, limit))


def _use_scratch(scratch: str) -> None:
    """Temporary files of the child (and of the Tesseract it starts) go to its own directory."""
    tempfile.tempdir = scratch
    for name in ("TMPDIR", "TMP", "TEMP"):
        os.environ[name] = scratch


def _empty_scratch(scratch: str) -> None:
    for entry in os.scandir(scratch):
        if entry.is_dir(follow_symlinks=False):
            shutil.rmtree(entry.path, ignore_errors=True)
        else:
            with contextlib.suppress(OSError):
                os.unlink(entry.path)


def _first_word(command: str) -> str:
    """The program of a command line (Windows quotes a path with spaces)."""
    if command.startswith('"'):
        return command[1:].split('"', 1)[0]
    return command.split(" ", 1)[0]


def program_of(args: tuple[Any, ...]) -> str:
    """The program a ``subprocess.Popen`` audit event starts, as a lower-case base name."""
    executable, argv = args[0], args[1]
    if executable is None and isinstance(argv, str | bytes):
        executable = _first_word(os.fsdecode(argv))
    elif executable is None:
        executable = next(iter(argv), "")
    name = os.path.basename(os.fsdecode(executable)).lower()
    return name.removesuffix(".exe")


class SandboxGuard:
    """The audit hook of the child: no network, no program but the allowed ones."""

    def __init__(self, programs: tuple[str, ...]):
        self.programs = programs

    def __call__(self, event: str, args: tuple[Any, ...]) -> None:
        if event in _NETWORK_EVENTS:
            raise PermissionError("the scan child has no network")
        if event in _EXEC_EVENTS:
            raise PermissionError("the scan child starts no programs")
        if event == "subprocess.Popen" and program_of(args) not in self.programs:
            raise PermissionError("the scan child starts only Tesseract")


def _load_target(target: str) -> Any:
    module_name, _, attr = target.partition(":")
    module = importlib.import_module(module_name)
    warm = getattr(module, "default_templates", None)  # the template set loads once, here
    if callable(warm):
        warm()
    return getattr(module, attr)


def _options(
    tax_year: int | None, barcodes: bool = False, skip_types: frozenset[str] = frozenset()
) -> dict[str, Any]:
    """What the worker decided from the flags; the child only obeys."""
    options: dict[str, Any] = {} if tax_year is None else {"tax_year": tax_year}
    if barcodes:  # K09, flag document.barcodes
        options["barcodes_enabled"] = True
    if skip_types:  # TX06 to TX08, flag documents.more_types
        options["skip_types"] = skip_types
    return options


def _answer(fn: Any, data: bytes, filename: str, options: dict[str, Any]) -> tuple[Any, ...]:
    try:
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


def child_main(conn: Connection, target: str, config: ChildConfig) -> None:
    _harden_child(config)
    try:
        fn = _load_target(target)
    except Exception as exc:
        conn.send(("failed", type(exc).__name__))
        return
    sys.addaudithook(SandboxGuard(config.programs))  # after the imports, before any file
    conn.send(("ready",))
    while True:
        try:
            msg = conn.recv()
        except (EOFError, OSError):
            return
        if msg is None:
            return
        reply = _answer(fn, msg[0], msg[1], _options(*msg[2:]))
        _empty_scratch(config.scratch)
        try:
            conn.send(reply)
        except MemoryError:
            conn.send(("memory",))
        if reply[0] in {"memory", "error"}:
            return  # not a clean answer: the parent starts a fresh child
