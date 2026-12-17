"""The Bulgarian scanner adapter: registered as entry point ``BG`` of the group
``taxfiller.scanner_adapters`` (pyproject.toml)."""

from __future__ import annotations

import re
from collections.abc import Callable
from pathlib import Path
from types import MappingProxyType
from typing import Any

from docscan.adapters import IdentifierRule, Repair
from docscan.numbers import parse_amount
from docscan.templates import default_templates_dir

from . import identifiers as ids
from . import text

_TEN_DIGITS = re.compile(r"\b\d{10}\b")


class BulgarianScannerAdapter:
    """Bulgarian documents: Cyrillic and Latin, d.m.yyyy dates, ЕГН, ЛНЧ, ЕИК, BG IBANs."""

    country = "BG"
    ocr_languages = "bul+eng"
    min_script_ratio = text.MIN_SCRIPT_RATIO
    digit_lookalikes = MappingProxyType(ids._DIGIT_LOOKALIKES)
    identifiers = MappingProxyType(
        {
            "egn": IdentifierRule(_TEN_DIGITS, (10,), ids.is_valid_egn),
            # the "ЕГН/ЛН/ЛНЧ" box of the NRA forms, valid as either checksum
            "personal_id": IdentifierRule(_TEN_DIGITS, (10,), ids.is_valid_personal_id),
            "eik": IdentifierRule(re.compile(r"\b\d{13}\b|\b\d{9}\b"), (9, 13), ids.is_valid_eik),
        }
    )
    date_pattern = text.DATE_RE
    iban_fold_variants = text.IBAN_FOLD_VARIANTS

    def fold_text(self, value: str) -> str:
        return text.fold_text(value)

    def is_known_letter(self, ch: str) -> bool:
        return text.is_known_letter(ch)

    def parse_date(self, value: str) -> tuple[str | None, bool]:
        return text.parse_date(value)

    def parse_number(self, value: str) -> str | None:
        return parse_amount(value)

    def repair_digits(self, raw: str, is_valid: Callable[[str], bool]) -> Repair:
        return ids.repair_digits(raw, is_valid)

    def repair_iban(self, value: str) -> str | None:
        return text.iban_digit_repair(value)

    def template_dir(self) -> Path:
        return default_templates_dir()  # templates stay in the service folder until CY13

    def generate_samples(self, out: Path, count: int, seed: int) -> Any:
        from .samples import generate_set  # noqa: PLC0415  (reportlab and fonts only when asked)

        return generate_set(out, count, seed)
