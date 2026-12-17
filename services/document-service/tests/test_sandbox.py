"""K24: scans run in a child process with a time and a memory limit. A file that hangs or kills
the child costs that child only: the next scan works, nothing is left running, and what a scan
returns is what an in-process scan returns."""

from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

import pytest

from docscan.ocr import OcrError
from docscan.pagepng import array_to_png
from docscan.pipeline import ScanError, scan
from docscan.sandbox import (
    ScanCrash,
    ScanSandbox,
    ScanSandboxError,
    ScanTimeout,
)

from .conftest import FIXTURES

TARGET = "tests.sandbox_targets:run"
PDF = "sb_45_1.label_value.00.pdf"
PHOTO = "sb_45_1.label_value.00.perspective.jpg"


def pid_alive(pid: int) -> bool:
    if sys.platform == "win32":
        import ctypes

        handle = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid)  # QUERY_LIMITED_INFORMATION
        if not handle:
            return False
        code = ctypes.c_ulong()
        ctypes.windll.kernel32.GetExitCodeProcess(handle, ctypes.byref(code))
        ctypes.windll.kernel32.CloseHandle(handle)
        return code.value == 259  # STILL_ACTIVE
    try:
        state = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()[0]
    except OSError:
        return False
    return state != "Z"  # a zombie is dead, only not collected yet


def wait_dead(pid: int, seconds: float = 10.0) -> bool:
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if not pid_alive(pid):
            return True
        time.sleep(0.1)
    return not pid_alive(pid)


@pytest.fixture
def sandbox():
    box = ScanSandbox(timeout=3, memory_limit_mb=1024, target=TARGET)
    yield box
    box.close()


def test_results_are_those_of_an_in_process_scan():
    box = ScanSandbox()
    try:
        for name in (PDF, PHOTO, PDF):
            data = (FIXTURES / name).read_bytes()
            direct, sandboxed = scan(data, ""), box.scan(data, "")
            assert sandboxed.fields, "the sample must yield fields"
            assert sandboxed.to_json() == direct.to_json()
            # the child sends the prepared pages as PNG: what the worker would have encoded itself
            assert sandboxed.prepared_pages == []
            assert sandboxed.page_pngs == [array_to_png(p) for p in direct.prepared_pages]
        assert box.started == 1, "one child served all three scans"
    finally:
        box.close()


def test_a_clean_child_is_reused_and_replaced_after_n_scans():
    box = ScanSandbox(max_scans=2, target=TARGET)
    try:
        first, second, third = (box.scan(b"pid") for _ in range(3))
        assert first == second != third
        assert box.started == 2
    finally:
        box.close()


def test_the_tax_year_reaches_the_scan_in_the_child(sandbox):
    """CY13: the worker passes the case's tax year, which picks the templates that serve it."""
    assert sandbox.scan(b"year", "", tax_year=2025) == 2025
    assert sandbox.scan(b"year") is None


def test_errors_of_the_scan_keep_their_type_and_the_child(sandbox):
    pid = sandbox.scan(b"pid")
    with pytest.raises(ScanError):
        sandbox.scan(b"scan_error")
    with pytest.raises(OcrError):
        sandbox.scan(b"ocr_error")
    assert sandbox.scan(b"pid") == pid


def test_an_unexpected_exception_is_an_infrastructure_error_and_a_fresh_child(sandbox):
    pid = sandbox.scan(b"pid")
    with pytest.raises(ScanSandboxError):
        sandbox.scan(b"boom")
    assert wait_dead(pid)
    assert sandbox.scan(b"pid") != pid


def test_a_hanging_scan_is_killed_with_what_it_started_and_the_next_scan_works(sandbox, tmp_path):
    pid = sandbox.scan(b"pid")
    pid_file = tmp_path / "grandchild.pid"
    t0 = time.monotonic()
    with pytest.raises(ScanTimeout):
        sandbox.scan(f"hang:{pid_file}".encode())
    assert time.monotonic() - t0 < 15
    assert wait_dead(pid), "the child is gone"
    assert wait_dead(int(pid_file.read_text())), "the process the child started is gone"
    assert sandbox.scan(b"fine") == "fine"
    assert sandbox.scan(b"pid") != pid


def test_a_crashing_child_is_reported_and_replaced(sandbox):
    pid = sandbox.scan(b"pid")
    with pytest.raises(ScanCrash) as info:
        sandbox.scan(b"crash")
    assert info.value.exit_code == 139
    assert wait_dead(pid)
    assert sandbox.scan(b"fine") == "fine"


@pytest.mark.skipif(not sys.platform.startswith("linux"), reason="address-space limits are Linux")
def test_a_memory_hog_stops_at_the_limit_and_the_next_scan_works():
    box = ScanSandbox(timeout=30, memory_limit_mb=600, target=TARGET)
    try:
        pid = box.scan(b"pid")
        with pytest.raises(ScanCrash):
            box.scan(b"hog")
        assert wait_dead(pid)
        assert box.scan(b"fine") == "fine"
    finally:
        box.close()


def test_a_child_that_died_while_idle_is_replaced_without_blaming_a_file(sandbox):
    pid = sandbox.scan(b"pid")
    sandbox._proc.kill()
    sandbox._proc.join(10)
    assert not pid_alive(pid)
    assert sandbox.scan(b"pid") != pid


def test_close_leaves_no_process_and_refuses_more_work(sandbox):
    sandbox.start()
    pid = sandbox.pid
    assert pid_alive(pid)
    sandbox.close()
    assert wait_dead(pid)
    with pytest.raises(ScanSandboxError):
        sandbox.scan(b"fine")
    sandbox.close()  # twice is fine


HOLDER = """
import sys
from docscan.sandbox import ScanSandbox
box = ScanSandbox(timeout=60, target="tests.sandbox_targets:run")
print(box.scan(b"pid"), flush=True)
try:
    box.scan(b"hang:" + sys.argv[1].encode())
finally:
    pass
"""


def test_a_worker_killed_hard_does_not_leave_its_child(tmp_path):
    pid_file = tmp_path / "grandchild.pid"
    holder = subprocess.Popen(
        [sys.executable, "-c", HOLDER, str(pid_file)],
        stdout=subprocess.PIPE,
        text=True,
        cwd=Path(__file__).parents[1],
    )
    try:
        child = int(holder.stdout.readline())
        end = time.monotonic() + 15
        while not pid_file.exists() and time.monotonic() < end:
            time.sleep(0.1)
        grandchild = int(pid_file.read_text())
        assert pid_alive(child)
        holder.kill()
        holder.wait(10)
        assert wait_dead(child), "the child ends with the worker"
        if sys.platform != "win32":
            assert wait_dead(grandchild), "so does what the child started"
    finally:
        holder.kill()
        for p in (child, int(pid_file.read_text()) if pid_file.exists() else None):
            if p and pid_alive(p) and sys.platform != "win32":
                subprocess.run(["kill", "-9", str(p)], check=False)
