"""Country adapters of the scanner (CY12): the ScannerAdapter interface and its registry.

The core pipeline (imaging, text layer, OCR call, word boxes, fuzzy matching, classification,
extraction, checks) is country-neutral. Everything that depends on the country is asked of the
adapter: OCR languages, identifier recognisers and validators, lookalike folding, date and number
formats, the script check of a text layer and the defaults of a template (locale, languages). The
templates themselves come from the country's rule packs (``docscan.pipeline.packs``, CY13).

Adapters are separate packages (``docscan_bg`` today) found through the Python entry point group
``taxfiller.scanner_adapters``; the entry point's name is the country code and its value a
zero-argument callable (usually the class) returning the adapter. The core never imports an
adapter package (``tests/test_adapters.py`` enforces it). A process scans for one country: the
one named by ``SCAN_COUNTRY`` (default ``BG``), as the per-country workers of the design do.
"""

from __future__ import annotations

import os
import re
import threading
from collections.abc import Callable, Iterable, Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass
from importlib.metadata import EntryPoint, entry_points
from pathlib import Path
from typing import Any, Protocol, Self, runtime_checkable

ENTRY_POINT_GROUP = "taxfiller.scanner_adapters"
COUNTRY_ENV = "SCAN_COUNTRY"
DEFAULT_COUNTRY = "BG"
_COUNTRY_RE = re.compile(r"^[A-Z]{2}$")


@dataclass(frozen=True)
class IdentifierRule:
    """How a field type that holds a country identifier is found and checked."""

    pattern: re.Pattern[str]  # default pattern of the field type (a template may give its own)
    lengths: tuple[int, ...]  # compact lengths a loose word may have when the pattern finds none
    validate: Callable[[str], bool]  # checksum rule


@dataclass(frozen=True)
class Repair:
    """Outcome of validating a digit identifier read by OCR."""

    value: str
    valid: bool
    repaired: bool


FoldTable = Mapping[int, str] | None


@runtime_checkable
class ScannerAdapter(Protocol):
    """What the core asks of a country. Implementations must be deterministic."""

    country: str  # ISO 3166-1 alpha-2, upper case; equals the entry point name
    ocr_languages: str  # Tesseract ``-l`` value, e.g. "bul+eng"
    # ``locale`` and ``languages`` of a template that names none, e.g. "bg-BG" and ("bul",)
    template_locale: str
    template_languages: tuple[str, ...]
    min_script_ratio: float  # share of letters of a text layer that must be in known scripts
    digit_lookalikes: Mapping[str, str]  # letters OCR confuses with digits -> the digit
    identifiers: Mapping[str, IdentifierRule]  # template field type -> rule
    date_pattern: re.Pattern[str]  # default pattern of the ``date`` field type
    iban_fold_variants: tuple[tuple[str, FoldTable], ...]  # (check name, 1:1 table) tried in order
    # printed phrases that say a page carries medical data: its recognised text is not kept
    health_cues: tuple[str, ...]

    def fold_text(self, text: str) -> str:
        """Fold lookalike letters of mixed-script OCR output (input already case-folded, 1:1)."""
        ...

    def is_known_letter(self, ch: str) -> bool:
        """A letter of a script this country's documents are printed in."""
        ...

    def tidy_text(self, text: str) -> str:
        """A text value with the usual misreads of this country's OCR language undone ("T. 2" for
        "т. 2"); unsure means unchanged."""
        ...

    def parse_date(self, text: str) -> tuple[str | None, bool]:
        """ISO date and whether it is a calendar date; (None, False) when not date-shaped."""
        ...

    def parse_number(self, text: str) -> str | None:
        """An amount in local format as a plain decimal string with two places, or None."""
        ...

    def repair_digits(self, raw: str, is_valid: Callable[[str], bool]) -> Repair:
        """Validate an identifier; repair OCR lookalikes only when exactly one candidate passes."""
        ...

    def repair_iban(self, value: str) -> str | None:
        """A local IBAN with digit-position lookalikes repaired, if mod-97 then passes."""
        ...

    def generate_samples(self, out: Path, count: int, seed: int) -> Any:
        """Write a synthetic golden set (no real person or company) into ``out``."""
        ...


class AdapterError(LookupError):
    """A scanner adapter cannot be found or loaded."""

    @classmethod
    def not_a_country_code(cls, ep: EntryPoint) -> Self:
        return cls(f"scanner adapter entry point {ep.name!r} is not a country code")

    @classmethod
    def failed_to_load(cls, ep: EntryPoint, exc: Exception) -> Self:
        return cls(f"scanner adapter {ep.name} ({ep.value}) failed to load: {exc}")

    @classmethod
    def not_an_adapter(cls, ep: EntryPoint) -> Self:
        return cls(f"scanner adapter {ep.name} ({ep.value}) is not a ScannerAdapter")

    @classmethod
    def country_mismatch(cls, ep: EntryPoint, country: str) -> Self:
        return cls(
            f"scanner adapter {ep.value} says country {country!r}, registered as {ep.name!r}"
        )


class UnknownCountryError(AdapterError):
    @classmethod
    def for_country(cls, country: str, installed: str) -> Self:
        return cls(
            f"no scanner adapter for country {country!r} (installed: {installed}; "
            f"entry point group {ENTRY_POINT_GROUP!r})"
        )


class DuplicateCountryError(AdapterError):
    @classmethod
    def for_countries(cls, detail: str) -> Self:
        return cls(f"more than one scanner adapter for a country ({detail})")


class ScannerAdapterRegistry:
    """Adapters by country code, loaded from entry points in a fixed order."""

    def __init__(self, adapters: Mapping[str, ScannerAdapter]):
        self._adapters = dict(sorted(adapters.items()))

    @classmethod
    def from_entry_points(cls, eps: Iterable[EntryPoint] | None = None) -> ScannerAdapterRegistry:
        found = list(entry_points(group=ENTRY_POINT_GROUP) if eps is None else eps)
        unique = sorted({(ep.name, ep.value): ep for ep in found}.items())
        values: dict[str, list[str]] = {}
        for (name, value), _ in unique:
            values.setdefault(name, []).append(value)
        duplicates = {n: v for n, v in values.items() if len(v) > 1}
        if duplicates:
            detail = "; ".join(f"{n}: {', '.join(v)}" for n, v in sorted(duplicates.items()))
            raise DuplicateCountryError.for_countries(detail)
        return cls({ep.name: _load(ep) for _, ep in unique})

    @property
    def countries(self) -> tuple[str, ...]:
        return tuple(self._adapters)

    def get(self, country: str) -> ScannerAdapter:
        adapter = self._adapters.get(country.upper())
        if adapter is None:
            installed = ", ".join(self._adapters) or "none"
            raise UnknownCountryError.for_country(country, installed)
        return adapter


def _load(ep: EntryPoint) -> ScannerAdapter:
    if not _COUNTRY_RE.match(ep.name):
        raise AdapterError.not_a_country_code(ep)
    try:
        adapter = ep.load()()
    except Exception as exc:
        raise AdapterError.failed_to_load(ep, exc) from exc
    if not isinstance(adapter, ScannerAdapter):
        raise AdapterError.not_an_adapter(ep)
    if adapter.country != ep.name:
        raise AdapterError.country_mismatch(ep, adapter.country)
    return adapter


class _State:
    lock = threading.Lock()
    registry: ScannerAdapterRegistry | None = None
    active: ScannerAdapter | None = None
    override: ScannerAdapter | None = None


def registry() -> ScannerAdapterRegistry:
    with _State.lock:
        if _State.registry is None:
            _State.registry = ScannerAdapterRegistry.from_entry_points()
        return _State.registry


def configured_country() -> str:
    return (os.environ.get(COUNTRY_ENV) or DEFAULT_COUNTRY).strip().upper()


def current_adapter() -> ScannerAdapter:
    """The adapter this process scans with: an override from ``use_adapter``, else the one of
    ``SCAN_COUNTRY``."""
    if _State.override is not None:
        return _State.override
    if _State.active is None:
        _State.active = registry().get(configured_country())
    return _State.active


@contextmanager
def use_adapter(adapter: ScannerAdapter) -> Iterator[ScannerAdapter]:
    """Scan with ``adapter`` inside the block (tests, tools). Visible to every thread."""
    previous, _State.override = _State.override, adapter
    try:
        yield adapter
    finally:
        _State.override = previous


def reset() -> None:
    """Forget the loaded registry and adapter (tests that change ``SCAN_COUNTRY``)."""
    with _State.lock:
        _State.registry, _State.active = None, None
