"""Strict readers for the values a statement holds: amounts, currencies, dates, IBANs."""

from __future__ import annotations

import re
from datetime import date
from decimal import Decimal

from docscan.pipeline.iban import is_valid_iban, normalise_iban

from .model import StatementError

_AMOUNT = re.compile(r"^[0-9]{1,15}(\.[0-9]{1,5})?$")
_CURRENCY = re.compile(r"^[A-Z]{3}$")
_DATE = re.compile(r"^([0-9]{4})-([0-9]{2})-([0-9]{2})$")


def amount(text: str | None, where: str | None = None) -> Decimal:
    """A non-negative decimal with a point: no sign, exponent, separators or other digits."""
    if text is None or not _AMOUNT.match(text.strip()):
        raise StatementError("statement_invalid_amount", where)
    return Decimal(text.strip())


def currency(text: str | None, where: str | None = None) -> str:
    if text is None or not _CURRENCY.match(text.strip()):
        raise StatementError("statement_invalid_amount", where)
    return text.strip()


def iso_date(text: str | None, where: str | None = None) -> date:
    """``YYYY-MM-DD`` or the date part of an ISO date-time."""
    match = _DATE.match((text or "").strip()[:10])
    try:
        return _date_of(match)
    except ValueError:
        raise StatementError("statement_invalid_date", where) from None


def _date_of(match: re.Match[str] | None) -> date:
    """The date of a ``_DATE`` match; ValueError for no match, a year outside 1990 to 2100 or a
    day that does not exist."""
    if match is None:
        raise ValueError
    year = int(match[1])
    if not 1990 <= year <= 2100:
        raise ValueError
    return date(year, int(match[2]), int(match[3]))


def own_iban(text: str | None, where: str | None = None) -> str:
    """The statement's account: a valid IBAN (mod 97) or the file is refused."""
    value = normalise_iban(text or "")
    if not is_valid_iban(value):
        raise StatementError("statement_invalid_iban", where)
    return value


def other_iban(text: str | None) -> str | None:
    """A counterparty's IBAN: kept when valid, otherwise left out (the file is not refused)."""
    value = normalise_iban(text or "")
    return value if is_valid_iban(value) else None


def clean_text(text: str | None, limit: int = 140) -> str | None:
    """Single-spaced, control characters removed, cut at ``limit``; None when nothing is left."""
    if not text:
        return None
    kept = "".join(c if c.isprintable() else " " for c in text)
    out = " ".join(kept.split())[:limit]
    return out or None
