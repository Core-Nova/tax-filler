"""Fixtures of the round-trip test (M05): the rendered cases and the form 2001 template."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest

from docscan.pipeline.templates import load_templates

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))  # rows.py and compare.py sit beside the tests

DEFAULT_DIR = HERE.parents[1] / "build" / "roundtrip"


def rendered_dir() -> Path:
    return Path(os.environ.get("ROUNDTRIP_DIR", DEFAULT_DIR))


def rendered_cases() -> list[tuple[str, Path, dict]]:
    """(id, pdf path, meta) of every case the Kotlin render step wrote; empty before it ran."""
    folder = rendered_dir()
    out = []
    for meta_path in sorted(folder.glob("*.json")) if folder.is_dir() else []:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        out.append((meta["id"], meta_path.with_suffix(".pdf"), meta))
    return out


def pytest_generate_tests(metafunc):
    if "case" in metafunc.fixturenames:
        cases = rendered_cases()
        metafunc.parametrize("case", cases, ids=[c[0] for c in cases])


@pytest.fixture(scope="session")
def templates():
    return load_templates(HERE / "templates")
