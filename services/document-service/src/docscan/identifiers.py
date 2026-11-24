"""Checksum rules for Bulgarian identifiers, and single-substitution repair of OCR misreads.

Source: skills/tax-law/bg-identifiers-and-validation. Mirrors libs/validation (Kotlin);
the two implementations are kept in step by shared test vectors.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date

_EGN_WEIGHTS = (2, 4, 8, 5, 10, 9, 7, 3, 6)
_LNCH_WEIGHTS = (21, 19, 17, 13, 11, 9, 7, 3, 1)
_IBAN_SHAPE = re.compile(r"^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$")
_IBAN_BG = re.compile(r"^BG[0-9]{2}[A-Z]{4}[0-9]{6}[A-Z0-9]{8}$")

# Lookalikes an OCR engine confuses in digit strings (Cyrillic and Latin letters for digits).
_DIGIT_LOOKALIKES: dict[str, str] = {
    "О": "0", "о": "0", "O": "0", "o": "0", "D": "0",
    "З": "3", "з": "3",
    "б": "6", "Б": "6", "b": "6",
    "В": "8", "B": "8",
    "I": "1", "l": "1", "|": "1", "І": "1",
    "S": "5", "s": "5",
    "Z": "2", "z": "2",
    "g": "9", "q": "9",
}  # fmt: skip


def egn_birth_date(value: str) -> date | None:
    if len(value) != 10 or not value.isascii() or not value.isdigit():
        return None
    yy, mm, dd = int(value[0:2]), int(value[2:4]), int(value[4:6])
    if 1 <= mm <= 12:
        year, month = 1900 + yy, mm
    elif 21 <= mm <= 32:
        year, month = 1800 + yy, mm - 20
    elif 41 <= mm <= 52:
        year, month = 2000 + yy, mm - 40
    else:
        return None
    try:
        return date(year, month, dd)
    except ValueError:
        return None


def egn_check_digit(first_nine: str) -> int:
    rem = sum(int(first_nine[i]) * _EGN_WEIGHTS[i] for i in range(9)) % 11
    return 0 if rem == 10 else rem


def is_valid_egn(value: str) -> bool:
    return egn_birth_date(value) is not None and egn_check_digit(value) == int(value[9])


def is_valid_lnch(value: str) -> bool:
    if len(value) != 10 or not value.isascii() or not value.isdigit():
        return False
    return sum(int(value[i]) * _LNCH_WEIGHTS[i] for i in range(9)) % 10 == int(value[9])


def is_valid_personal_id(value: str) -> bool:
    """A person's number as the NRA forms print it ("ЕГН/ЛН/ЛНЧ"): valid as an ЕГН or as an ЛНЧ.

    ЛН (личен номер) is assumed to follow one of the two checksums [verify]; a service number of
    the NRA register (Сл. №) has no published checksum and is never accepted here, so it stays for
    the person to type.
    """
    return is_valid_egn(value) or is_valid_lnch(value)


def _eik_check9(v: str) -> int:
    rem = sum(int(v[i]) * (i + 1) for i in range(8)) % 11
    if rem == 10:
        rem = sum(int(v[i]) * (i + 3) for i in range(8)) % 11
    return 0 if rem == 10 else rem


def _eik_check13(v: str) -> int:
    rem = sum(int(v[8 + i]) * w for i, w in enumerate((2, 7, 3, 5))) % 11
    if rem == 10:
        rem = sum(int(v[8 + i]) * w for i, w in enumerate((4, 9, 5, 7))) % 11
    return 0 if rem == 10 else rem


def is_valid_eik(value: str) -> bool:
    if not value.isascii() or not value.isdigit():
        return False
    if len(value) == 9:
        return _eik_check9(value) == int(value[8])
    if len(value) == 13:
        return _eik_check9(value) == int(value[8]) and _eik_check13(value) == int(value[12])
    return False


def normalise_iban(value: str) -> str:
    return value.replace(" ", "").upper()


def _iban_mod97(v: str) -> int:
    rearranged = v[4:] + v[:4]
    digits = "".join(c if c.isdigit() else str(ord(c) - ord("A") + 10) for c in rearranged)
    return int(digits) % 97


def is_valid_iban(value: str) -> bool:
    v = normalise_iban(value)
    return bool(_IBAN_SHAPE.match(v)) and _iban_mod97(v) == 1


def is_bulgarian_iban(value: str) -> bool:
    v = normalise_iban(value)
    return bool(_IBAN_BG.match(v)) and _iban_mod97(v) == 1


@dataclass(frozen=True)
class Repair:
    """Outcome of validating a digit identifier read by OCR."""

    value: str
    valid: bool
    repaired: bool


def repair_digits(raw: str, is_valid) -> Repair:
    """Validate ``raw``; if it fails, try to fix OCR lookalikes.

    Rules, from the tax-law skill: only substitutions from the lookalike table are tried, and a
    correction is accepted only when exactly one candidate validates. Anything ambiguous stays
    invalid, so a wrong value is never silently accepted.
    """
    compact = re.sub(r"[\s.\-]", "", raw)
    if is_valid(compact):
        return Repair(compact, True, compact != raw)

    # Letters that can only be misread digits are replaced outright.
    letters_fixed = "".join(_DIGIT_LOOKALIKES.get(c, c) for c in compact)
    if letters_fixed != compact and is_valid(letters_fixed):
        return Repair(letters_fixed, True, True)

    return Repair(compact, False, False)
