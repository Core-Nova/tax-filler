"""Functions the scan sandbox runs in tests (``tests.sandbox_targets:run``): the command is the
file's content, so one target can hang, crash or use memory on demand."""

from __future__ import annotations

import os
import socket
import subprocess
import sys
import tempfile
import time
from typing import Any

from docscan.pipeline.engine import ScanError
from docscan.pipeline.ocr import OcrError


def run(data: bytes, filename: str = "", tax_year: int | None = None) -> object:
    command, _, arg = data.decode().partition(":")
    if command == "pid":
        return os.getpid()
    if command == "year":  # the tax year the parent passed (CY13)
        return tax_year
    if command == "hang":  # a grandchild like Tesseract, then no answer
        _start_grandchild(arg)
        # test-quality: allow-sleep the child must hang until the parent kills it
        time.sleep(3600)
    if command == "crash":
        os._exit(139)
    if command == "hog":
        _hog()
    if command == "boom":
        raise KeyError("unexpected")
    if command == "scan_error":
        raise ScanError("not a document")
    if command == "ocr_error":
        raise OcrError("engine missing")
    return command


def _start_grandchild(pid_file: str) -> None:
    # test-quality: allow-sleep the grandchild must outlive the child (group kill)
    child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(3600)"])
    with open(pid_file, "w", encoding="ascii") as fh:
        fh.write(str(child.pid))


def _hog() -> None:
    blocks = []
    while True:
        blocks.append(bytearray(64 * 1024 * 1024))
        # test-quality: allow-sleep the child allocates slowly until the memory limit stops it
        time.sleep(0.01)


def _once(data: bytes) -> None:
    """``% crash-once:<path>``: the first scan of the file dies, the next one works."""
    marker = b"% crash-once:"
    if marker in data:
        path = data.split(marker, 1)[1].split(b"\n", 1)[0].decode()
        if not os.path.exists(path):
            open(path, "w").close()
            os._exit(137)


def scan_or_misbehave(data: bytes, filename: str = "", **options: Any) -> object:
    """The real scan, except for files that carry a marker comment after the PDF."""
    from docscan.pipeline.engine import scan_upload

    if b"% hang-now" in data:
        # test-quality: allow-sleep the child must hang until the parent kills it
        time.sleep(3600)
    if b"% crash-now" in data:
        os._exit(139)
    _once(data)
    if b"% slow-now" in data:
        # test-quality: allow-sleep a slow scan, proves the timeout is not hit for a short delay
        time.sleep(1.5)
    return scan_upload(data, filename, **options)


def probe(data: bytes, filename: str = "", tax_year: int | None = None) -> object:
    """P08: what the child may do. ``net`` and ``exec`` answer the exception type they meet,
    ``tmp`` writes a file to the temporary directory and answers its folder and the files there,
    ``pixels`` answers the decoder limits."""
    command = data.decode()
    if command == "net":
        return _attempt(lambda: socket.create_connection(("127.0.0.1", 9), timeout=1))
    if command == "dns":
        return _attempt(lambda: socket.getaddrinfo("example.invalid", 80))
    if command == "exec":
        return _attempt(lambda: subprocess.run(["git", "--version"], check=False))
    if command == "tmp":
        with tempfile.NamedTemporaryFile(delete=False) as fh:
            fh.write(b"x")
        folder = os.path.dirname(fh.name)
        return folder, sorted(os.listdir(folder))
    from PIL import Image

    return Image.MAX_IMAGE_PIXELS, os.environ.get("OPENCV_IO_MAX_IMAGE_PIXELS")


def _attempt(action: object) -> str:
    try:
        action()  # type: ignore[operator]
    except Exception as exc:
        return type(exc).__name__
    return "allowed"
