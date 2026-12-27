"""CY12: scanner adapters behind entry points, and a core that never imports one."""

import ast
import re
from importlib.metadata import EntryPoint
from pathlib import Path

import pytest

from docscan.pipeline import adapters
from docscan.pipeline.adapters import (
    ENTRY_POINT_GROUP,
    AdapterError,
    DuplicateCountryError,
    ScannerAdapter,
    ScannerAdapterRegistry,
    UnknownCountryError,
    current_adapter,
    use_adapter,
)
from docscan.pipeline.extract import parse_date
from docscan.pipeline.fuzzy import normalise
from docscan_bg import BulgarianScannerAdapter

CORE = Path(__file__).resolve().parents[1] / "src" / "docscan"
ADAPTER_PACKAGE = re.compile(r"^docscan_[a-z]{2}(\.|$)")


def _ep(name: str, value: str) -> EntryPoint:
    return EntryPoint(name=name, value=value, group=ENTRY_POINT_GROUP)


class _Fake(BulgarianScannerAdapter):
    """A made-up country for registry tests (behaves as BG apart from its code)."""

    country = "XT"
    ocr_languages = "eng"


def make_fake() -> _Fake:
    return _Fake()


def test_bg_adapter_is_installed_through_the_entry_point():
    reg = ScannerAdapterRegistry.from_entry_points()
    assert "BG" in reg.countries
    bg = reg.get("bg")
    assert isinstance(bg, ScannerAdapter)
    assert isinstance(bg, BulgarianScannerAdapter)
    assert bg.ocr_languages == "bul+eng"
    assert set(bg.identifiers) == {"egn", "personal_id", "eik"}


def test_the_default_country_is_bg(monkeypatch):
    monkeypatch.delenv(adapters.COUNTRY_ENV, raising=False)
    adapters.reset()
    try:
        assert current_adapter().country == "BG"
    finally:
        adapters.reset()


def test_unknown_country_is_a_clear_error(monkeypatch):
    monkeypatch.setenv(adapters.COUNTRY_ENV, "zz")
    adapters.reset()
    try:
        with pytest.raises(UnknownCountryError, match=r"'ZZ'.*installed: BG"):
            current_adapter()
    finally:
        adapters.reset()


def test_duplicate_country_is_refused():
    eps = [
        _ep("BG", "docscan_bg.adapter:BulgarianScannerAdapter"),
        _ep("BG", "tests.test_adapters:make_fake"),
    ]
    with pytest.raises(DuplicateCountryError, match="BG"):
        ScannerAdapterRegistry.from_entry_points(eps)


def test_the_same_entry_point_seen_twice_is_one_adapter():
    ep = _ep("BG", "docscan_bg.adapter:BulgarianScannerAdapter")
    assert ScannerAdapterRegistry.from_entry_points([ep, ep]).countries == ("BG",)


def test_loading_is_deterministic_and_sorted():
    eps = [_ep("XT", "tests.test_adapters:make_fake"),
           _ep("BG", "docscan_bg.adapter:BulgarianScannerAdapter")]  # fmt: skip
    assert ScannerAdapterRegistry.from_entry_points(eps).countries == ("BG", "XT")
    assert ScannerAdapterRegistry.from_entry_points(reversed(eps)).countries == ("BG", "XT")


@pytest.mark.parametrize(
    ("name", "value", "message"),
    [
        ("BG", "tests.test_adapters:make_fake", "says country 'XT'"),
        ("Bulgaria", "docscan_bg.adapter:BulgarianScannerAdapter", "not a country code"),
        ("XT", "tests.test_adapters:does_not_exist", "failed to load"),
        ("XT", "pathlib:Path", "not a ScannerAdapter"),
    ],
)
def test_a_bad_entry_point_is_a_clear_error(name, value, message):
    with pytest.raises(AdapterError, match=message):
        ScannerAdapterRegistry.from_entry_points([_ep(name, value)])


def test_use_adapter_overrides_and_restores():
    before = current_adapter()
    with use_adapter(make_fake()) as fake:
        assert current_adapter() is fake
    assert current_adapter() is before


def test_core_helpers_go_through_the_adapter():
    # BG: d.m.yyyy dates and Latin lookalikes folded to Cyrillic
    assert parse_date("05.03.2024") == ("2024-03-05", True)
    # the forms foreign papers use: ISO, and English with the month in words
    assert parse_date("2024-03-05") == ("2024-03-05", True)
    assert parse_date("5 March 2024") == ("2024-03-05", True)
    assert parse_date("31 Dec. 2024") == ("2024-12-31", True)
    assert parse_date("2024-02-30") == ("2024-02-30", False)
    assert parse_date("5 Marz 24") == (None, False)
    assert normalise("Cmetka") == normalise("Сметка")


def _imported_modules(path: Path) -> set[str]:
    names: set[str] = set()
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            names.update(a.name for a in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            names.add(node.module)
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            names.add(node.value)  # importlib.import_module("docscan_bg...") and the like
    return names


def test_the_core_never_imports_a_country_adapter():
    offenders = {
        f"{path.relative_to(CORE).as_posix()}: {name}"
        for path in sorted(CORE.rglob("*.py"))
        for name in _imported_modules(path)
        if ADAPTER_PACKAGE.match(name)
    }
    assert not offenders, sorted(offenders)
