"""The XT scanner adapter (fictional, tests only): Latin script, ISO and d/m/yyyy dates, amounts
with a dot as decimal mark, one identifier type ``xtin`` (six digits, a weighted check digit, the
same rule as jurisdictions/xt ``XtIdentifier``)."""

from __future__ import annotations

import re
from collections.abc import Callable
from datetime import date
from pathlib import Path
from types import MappingProxyType
from typing import Any

from docscan.pipeline.adapters import IdentifierRule, Repair
from docscan.pipeline.numbers import parse_amount

_SIX_DIGITS = re.compile(r"\b\d{6}\b")
_DATE_RE = re.compile(r"\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}/\d{1,2}/\d{4}\b")
_LOOKALIKES = {"O": "0", "o": "0", "I": "1", "l": "1", "S": "5", "B": "8"}


def xtin_check_digit(body: str) -> int:
    return sum((i + 1) * int(c) for i, c in enumerate(body)) % 10


def is_valid_xtin(value: str) -> bool:
    return len(value) == 6 and value.isdigit() and xtin_check_digit(value[:5]) == int(value[5])


def _parse_date(text: str) -> tuple[str | None, bool]:
    s = text.strip()
    iso = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", s)
    dmy = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})$", s)
    if iso:
        y, mo, d = (int(g) for g in iso.groups())
    elif dmy:
        d, mo, y = (int(g) for g in dmy.groups())
    else:
        return None, False
    try:
        return date(y, mo, d).isoformat(), True
    except ValueError:
        return f"{y:04d}-{mo:02d}-{d:02d}", False


class XtScannerAdapter:
    """Documents of the fictional country XT."""

    country = "XT"
    ocr_languages = "eng"
    template_locale = "en-XT"
    template_languages = ("eng",)
    min_script_ratio = 0.9
    digit_lookalikes = MappingProxyType(_LOOKALIKES)
    identifiers = MappingProxyType({"xtin": IdentifierRule(_SIX_DIGITS, (6,), is_valid_xtin)})
    date_pattern = _DATE_RE
    iban_fold_variants = (("raw", None),)
    health_cues = ("MEDICAL REPORT",)

    def fold_text(self, value: str) -> str:
        return value

    def is_known_letter(self, ch: str) -> bool:
        return ch.isascii() or "À" <= ch <= "ɏ"

    def tidy_text(self, value: str) -> str:
        return value

    def parse_date(self, value: str) -> tuple[str | None, bool]:
        return _parse_date(value)

    def parse_number(self, value: str) -> str | None:
        return parse_amount(value)

    def repair_digits(self, raw: str, is_valid: Callable[[str], bool]) -> Repair:
        value = "".join(_LOOKALIKES.get(c, c) for c in raw)
        return Repair(value, is_valid(value), value != raw)

    def repair_iban(self, value: str) -> str | None:
        return None

    def generate_samples(self, out: Path, count: int, seed: int) -> Any:
        from .samples import generate_set  # reportlab only when asked

        return generate_set(out, count, seed)
