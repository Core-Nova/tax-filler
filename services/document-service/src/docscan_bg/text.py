"""Bulgarian text conventions the scanner needs: d.m.yyyy dates, Cyrillic and Latin lookalike
folding, the scripts of a text layer and the repair of a Bulgarian IBAN (moved from
docscan.extract, docscan.fuzzy and docscan.textlayer in CY12, unchanged in behaviour; now under
docscan.pipeline)."""

from __future__ import annotations

import re
from datetime import date

from . import identifiers as ids

# d.m.yyyy as Bulgarian papers print it; yyyy-mm-dd and "5 March 2026" on the foreign ones a
# Bulgarian taxpayer or firm receives (invoices, broker statements)
_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
DATE_RE = re.compile(
    r"\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b|\b\d{4}-\d{2}-\d{2}\b"
    rf"|\b\d{{1,2}} (?:{'|'.join(_MONTHS)})[a-z]{{0,6}}\.? \d{{4}}\b",
    re.IGNORECASE,
)
# a sick note, a decision of a medical board, an epicrisis, an outpatient sheet: their titles
# and the captions of a diagnosis
HEALTH_CUES = (
    "БОЛНИЧЕН ЛИСТ",
    "ЕКСПЕРТНО РЕШЕНИЕ",
    "Диагноза",
    "МКБ код",
    "МКБ-10",
    "ЕПИКРИЗА",
    "АМБУЛАТОРЕН ЛИСТ",
)
MIN_SCRIPT_RATIO = 0.9  # share of letters that are Cyrillic or Latin
# Latin letters that look like Cyrillic ones: fuzzy matching compares in Cyrillic
_LATIN_TO_CYR = str.maketrans("aeopcxykmht", "аеорсхукмнт")


def fold_text(text: str) -> str:
    return text.translate(_LATIN_TO_CYR)


def parse_date(text: str) -> tuple[str | None, bool]:
    parts = _date_parts(text.strip())
    if parts is None:
        return None, False
    y, mo, d = parts
    try:
        return date(y, mo, d).isoformat(), True
    except ValueError:
        return f"{y:04d}-{mo:02d}-{d:02d}", False


def _date_parts(text: str) -> tuple[int, int, int] | None:
    """Year, month and day of a date in one of the forms of ``DATE_RE``."""
    m = re.match(r"^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$", text)
    if m:
        return int(m[3]), int(m[2]), int(m[1])
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", text)
    if m:
        return int(m[1]), int(m[2]), int(m[3])
    m = re.match(r"^(\d{1,2}) ([A-Za-z]{3})[a-z]*\.? (\d{4})$", text)
    if m and m[2].lower() in _MONTHS:
        return int(m[3]), _MONTHS.index(m[2].lower()) + 1, int(m[1])
    return None


# What Tesseract makes of short Cyrillic words between Cyrillic ones, and of the one letter in the
# numbers of the revenue agency and of sick notes
_TIDY = (
    (re.compile(r"\bT\. ?(?=\d)"), "т. "),
    (re.compile(r"(?<=[а-я] )no(?= )"), "по"),
    (re.compile(r"^E(?=\d{8,14}$)"), "Е"),
    (re.compile(r"^P(?=\d{8,14}$)"), "Р"),
    (re.compile(r"^(\d{4}) ?[NUH] ?(?=\d{7}$)"), r"\1И"),
    (re.compile(r"^(?:un|4n|чn)\. ?(?=\d)"), "чл. "),
    (re.compile(r"(?<=\d, )an\. ?(?=\d)"), "ал. "),
    (re.compile(r"(?<=^чл\. )(\d{1,3})a(?= )"), r"\1а"),
)


# a number plate has only letters that both scripts share: it is kept in Cyrillic
_PLATE_RE = re.compile(r"^[ABEKMHOPCTYXАВЕКМНОРСТУХ]{1,2} ?\d{4} ?[ABEKMHOPCTYXАВЕКМНОРСТУХ]{1,2}$")
_PLATE_LETTERS = str.maketrans("ABEKMHOPCTYX", "АВЕКМНОРСТУХ")


def tidy_text(text: str) -> str:
    if _PLATE_RE.match(text):
        return text.translate(_PLATE_LETTERS)
    for pattern, meant in _TIDY:
        text = pattern.sub(meant, text)
    return text


# IBAN: Cyrillic lookalikes folded to Latin (1:1, offsets preserved), З read as S or as 3
_CYR_TO_LAT = str.maketrans("ВСЕТНАКМОРХ", "BCETHAKMOPX")
IBAN_FOLD_VARIANTS = (
    ("raw", None),
    ("cyrillic_to_latin_s", {ord("З"): "S", ord("з"): "S", **_CYR_TO_LAT}),
    ("cyrillic_to_latin_3", {ord("З"): "3", ord("з"): "3", **_CYR_TO_LAT}),
)


_LETTER_FOR_DIGIT = {"0": "O", "1": "I", "5": "S", "8": "S"}


def iban_digit_repair(value: str) -> str | None:
    if len(value) == 22 and value[0] == "B":
        value = "BG" + value[2:]  # OCR reads the G of BG as C or 6; mod-97 still has to pass
    if not (value.startswith("BG") and len(value) == 22):
        return None
    chars = list(value)
    for i in (2, 3, *range(8, 14)):
        chars[i] = ids._DIGIT_LOOKALIKES.get(chars[i], chars[i])
    for i in range(4, 8):  # the bank code is letters
        chars[i] = _LETTER_FOR_DIGIT.get(chars[i], chars[i])
    fixed = "".join(chars)
    return fixed if ids.is_valid_iban(fixed) else None


def is_known_letter(ch: str) -> bool:
    return _is_cyrillic(ch) or _is_latin(ch)


def _is_cyrillic(ch: str) -> bool:
    return "Ѐ" <= ch <= "ӿ"


def _is_latin(ch: str) -> bool:
    return ch.isascii() or "À" <= ch <= "ɏ"
