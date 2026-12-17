"""Functions the scan sandbox runs in tests (``tests.sandbox_targets:run``): the command is the
file's content, so one target can hang, crash or use memory on demand."""

from __future__ import annotations

import os
import subprocess
import sys
import time

from docscan.ocr import OcrError
from docscan.pipeline import ScanError


def run(data: bytes, filename: str = "", tax_year: int | None = None) -> object:
    command, _, arg = data.decode().partition(":")
    if command == "pid":
        return os.getpid()
    if command == "year":  # the tax year the parent passed (CY13)
        return tax_year
    if command == "hang":  # a grandchild like Tesseract, then no answer
        _start_grandchild(arg)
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
    child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(3600)"])
    with open(pid_file, "w", encoding="ascii") as fh:
        fh.write(str(child.pid))


def _hog() -> None:
    blocks = []
    while True:
        blocks.append(bytearray(64 * 1024 * 1024))
        time.sleep(0.01)


def _once(data: bytes) -> None:
    """``% crash-once:<path>``: the first scan of the file dies, the next one works."""
    marker = b"% crash-once:"
    if marker in data:
        path = data.split(marker, 1)[1].split(b"\n", 1)[0].decode()
        if not os.path.exists(path):
            open(path, "w").close()
            os._exit(137)


def scan_or_misbehave(data: bytes, filename: str = "", tax_year: int | None = None) -> object:
    """The real scan, except for files that carry a marker comment after the PDF."""
    from docscan.pipeline import scan

    if b"% hang-now" in data:
        time.sleep(3600)
    if b"% crash-now" in data:
        os._exit(139)
    _once(data)
    if b"% slow-now" in data:
        time.sleep(1.5)
    return scan(data, filename, tax_year=tax_year)
