from __future__ import annotations

import json
import shutil
from functools import partial
from pathlib import Path

import pytest

from docscan.pipeline.golden import evaluate
from docscan.pipeline.words import Word
from docscan_bg.samples import generate_full_set, generate_set

FIXTURES = Path(__file__).parent / "fixtures"


def word(
    text: str,
    x0: float,
    y: float,
    w: float | None = None,
    conf: float = 1.0,
    h: float = 0.012,
    page: int = 0,
) -> Word:
    width = w if w is not None else 0.012 * len(text)
    return Word(text, conf, page, x0, y, x0 + width, y + h)


def line_of(y: float, *tokens: tuple[str, float], conf: float = 1.0) -> list[Word]:
    """Words on one line: (text, x0) pairs."""
    return [word(t, x, y, conf=conf) for t, x in tokens]


@pytest.fixture(scope="session")
def golden_dir(tmp_path_factory) -> Path:
    """Held-out synthetic set (seed 42; templates were tuned on seeds 1 and 7)."""
    d = tmp_path_factory.mktemp("golden")
    generate_set(d, count=3, seed=42)
    return d


@pytest.fixture(scope="session")
def golden_report(golden_dir) -> dict:
    return evaluate(golden_dir, workers=8)


@pytest.fixture(scope="session")
def golden_full_dir(tmp_path_factory) -> Path:
    """Full golden set (Q11; seed 2026, held out): 32 pages per layout, print styles and the
    extra capture conditions. Only the tests marked ``golden_full`` use it."""
    d = tmp_path_factory.mktemp("golden_full")
    generate_full_set(d)
    return d


@pytest.fixture(scope="session")
def golden_full_report(golden_full_dir) -> dict:
    return evaluate(golden_full_dir, workers=8)


@pytest.fixture(scope="session")
def fixture_expected() -> dict[str, dict]:
    return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in FIXTURES.glob("*.json")}


def _copy_into(tmp_path: Path, name: str) -> Path:
    dst = tmp_path / name
    shutil.copy(FIXTURES / name, dst)
    return dst


@pytest.fixture
def copy_fixture(tmp_path):
    return partial(_copy_into, tmp_path)
