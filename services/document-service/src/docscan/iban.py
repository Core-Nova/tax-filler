"""IBAN shape and the ISO 13616 mod-97 check: the same in every country."""

from __future__ import annotations

import re

_IBAN_SHAPE = re.compile(r"^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$")


def normalise_iban(value: str) -> str:
    return value.replace(" ", "").upper()


def iban_mod97(v: str) -> int:
    rearranged = v[4:] + v[:4]
    digits = "".join(c if c.isdigit() else str(ord(c) - ord("A") + 10) for c in rearranged)
    return int(digits) % 97


def is_valid_iban(value: str) -> bool:
    v = normalise_iban(value)
    return bool(_IBAN_SHAPE.match(v)) and iban_mod97(v) == 1
