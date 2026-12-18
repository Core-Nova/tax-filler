"""K24: scanning the same bytes gives exactly the same result (fields, confidence, checks,
classification) on every run, in a fresh process, and whatever the hash seed of that process."""

from __future__ import annotations

import hashlib
import os
import subprocess
import sys

import numpy as np
import pytest

from docscan.pipeline.engine import scan

from .conftest import FIXTURES

PDF = "sb_45_1.label_value.00.pdf"  # text layer path
PHOTO = "sb_45_1.label_value.00.perspective.jpg"  # preprocessing and OCR path
SCRIPT = """
import hashlib, sys
from docscan.pipeline.engine import scan
for path in sys.argv[1:]:
    with open(path, "rb") as fh:
        print(hashlib.sha256(scan(fh.read(), "").to_json().encode("utf-8")).hexdigest())
"""


def digest(path) -> str:
    return hashlib.sha256(scan(path.read_bytes(), "").to_json().encode("utf-8")).hexdigest()


@pytest.mark.parametrize("name", [PDF, PHOTO])
def test_repeated_scans_are_identical(name):
    data = (FIXTURES / name).read_bytes()
    first = scan(data, name)
    assert first.fields, "the sample must yield fields, or the comparison proves nothing"
    for _ in range(3):
        again = scan(data, name)
        assert again.to_json() == first.to_json()
        assert again.to_dict()["checks"] == first.to_dict()["checks"]
        assert [f.confidence for f in again.fields.values()] == [
            f.confidence for f in first.fields.values()
        ]
        assert len(again.prepared_pages) == len(first.prepared_pages)
        for a, b in zip(again.prepared_pages, first.prepared_pages, strict=True):
            assert np.array_equal(a, b)


def test_scan_does_not_depend_on_what_was_scanned_before():
    pdf, photo = (FIXTURES / PDF).read_bytes(), (FIXTURES / PHOTO).read_bytes()
    alone = scan(photo, "").to_json()
    scan(pdf, "")
    assert scan(photo, "").to_json() == alone


def fresh_process(hash_seed: str, *paths) -> list[str]:
    out = subprocess.run(
        [sys.executable, "-c", SCRIPT, *map(str, paths)],
        capture_output=True,
        text=True,
        timeout=120,
        check=True,
        env={**_clean_env(), "PYTHONHASHSEED": hash_seed},
    )
    return out.stdout.split()


def _clean_env() -> dict[str, str]:
    # PYTHONHASHSEED must reach the child, so no -I / -E here
    keep = ("PATH", "SYSTEMROOT", "TESSERACT_CMD", "TESSDATA_DIR", "TEMP", "TMP", "HOME")
    return {k: v for k, v in os.environ.items() if k in keep or k.startswith("VIRTUAL_ENV")}


def test_a_fresh_process_gives_the_same_result_whatever_the_hash_seed():
    paths = [FIXTURES / PDF, FIXTURES / PHOTO]
    here = [digest(p) for p in paths]
    assert fresh_process("0", *paths) == here
    assert fresh_process("987654", *paths) == here
