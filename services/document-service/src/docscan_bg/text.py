"""Bulgarian text conventions the scanner needs: d.m.yyyy dates, Cyrillic and Latin lookalike
folding, the scripts of a text layer and the repair of a Bulgarian IBAN (moved from
docscan.extract, docscan.fuzzy and docscan.textlayer in CY12, unchanged in behaviour; now under
docscan.pipeline)."""

from __future__ import annotations

import re
from datetime import date

from . import identifiers as ids

DATE_RE = re.compile(r"\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b")
MIN_SCRIPT_RATIO = 0.9  # share of letters that are Cyrillic or Latin
# Latin letters that look like Cyrillic ones: fuzzy matching compares in Cyrillic
_LATIN_TO_CYR = str.maketrans("aeopcxykmht", "аеорсхукмнт")


def fold_text(text: str) -> str:
    return text.translate(_LATIN_TO_CYR)


def parse_date(text: str) -> tuple[str | None, bool]:
    m = re.match(r"^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$", text.strip())
    if not m:
        return None, False
    d, mo, y = (int(g) for g in m.groups())
    try:
        return date(y, mo, d).isoformat(), True
    except ValueError:
        return f"{y:04d}-{mo:02d}-{d:02d}", False


# IBAN: Cyrillic lookalikes folded to Latin (1:1, offsets preserved), З read as S or as 3
_CYR_TO_LAT = str.maketrans("ВСЕТНАКМОРХ", "BCETHAKMOPX")
IBAN_FOLD_VARIANTS = (
    ("raw", None),
    ("cyrillic_to_latin_s", {ord("З"): "S", ord("з"): "S", **_CYR_TO_LAT}),
    ("cyrillic_to_latin_3", {ord("З"): "3", ord("з"): "3", **_CYR_TO_LAT}),
)


def iban_digit_repair(value: str) -> str | None:
    if len(value) == 22 and value[0] == "B":
        value = "BG" + value[2:]  # OCR reads the G of BG as C or 6; mod-97 still has to pass
    if not (value.startswith("BG") and len(value) == 22):
        return None
    chars = list(value)
    for i in (2, 3, *range(8, 14)):
        chars[i] = ids._DIGIT_LOOKALIKES.get(chars[i], chars[i])
    fixed = "".join(chars)
    return fixed if ids.is_valid_iban(fixed) else None


def is_known_letter(ch: str) -> bool:
    return _is_cyrillic(ch) or _is_latin(ch)


def _is_cyrillic(ch: str) -> bool:
    return "Ѐ" <= ch <= "ӿ"


def _is_latin(ch: str) -> bool:
    return ch.isascii() or "À" <= ch <= "ɏ"
