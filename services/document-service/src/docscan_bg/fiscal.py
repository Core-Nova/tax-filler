"""Bulgarian fiscal receipt QR code (Наредба № Н-18 of the Minister of Finance, on registering and
reporting sales through fiscal devices; K09).

Layout of the payload, five fields separated by ``*`` ``[verify]`` against the current text of
Н-18 (the appendix on the fiscal receipt's content) before a rule ships; this module is written
from the layout the NRA's receipt check asks for, not from the Regulation's text:

    <fiscal device number>*<receipt number>*<date>*<time>*<amount>

- fiscal device number: the 8 characters of the device's individual number (two letters and six
  digits, e.g. ``DT123456``) ``[verify]`` the exact pattern.
- receipt number: the receipt's serial number (digits), or the unique sale number (УНП,
  ``<device>-<operator code>-<sequence>``) on receipts that carry one ``[verify]``.
- date ``YYYY-MM-DD`` (also read as ``DD-MM-YYYY``, ``DD.MM.YYYY`` and ``YYYYMMDD``) and time
  ``HH:MM:SS`` (``HH:MM`` and ``HHMMSS`` too) ``[verify]`` format.
- amount: the receipt total, a decimal with a dot or a comma, in the receipt's currency (BGN
  until the euro changeover, EUR after; the payload does not name it) ``[verify]``.

A payload that does not match every part is not a fiscal receipt (None). Synthetic values only in
tests; real payloads are never stored in the repository.
"""

from __future__ import annotations

import re
from datetime import date, time
from decimal import Decimal, InvalidOperation

from docscan.pipeline.barcodes import BarcodeField, ParsedBarcode

KIND = "fiscal_receipt"
_DEVICE = re.compile(r"^[A-Z]{2}\d{6}$")
_RECEIPT = re.compile(r"^(?:\d{1,10}|[A-Z0-9]{8}-[A-Z0-9]{4}-\d{7})$")
_DATE = re.compile(
    r"^(\d{4})-(\d{2})-(\d{2})$|^(\d{2})[-.](\d{2})[-.](\d{4})$|^(\d{4})(\d{2})(\d{2})$"
)
_TIME = re.compile(r"^(\d{2}):?(\d{2})(?::?(\d{2}))?$")
_AMOUNT = re.compile(r"^\d{1,9}(?:[.,]\d{1,2})?$")
_PARTS = 5


def _iso_date(text: str) -> str | None:
    m = _DATE.match(text)
    if m is None:
        return None
    g = m.groups()
    if g[0]:
        y, mo, d = g[0], g[1], g[2]
    elif g[3]:
        d, mo, y = g[3], g[4], g[5]
    else:
        y, mo, d = g[6], g[7], g[8]
    try:
        return date(int(y), int(mo), int(d)).isoformat()
    except ValueError:
        return None


def _iso_time(text: str) -> str | None:
    m = _TIME.match(text)
    if m is None:
        return None
    try:
        return time(int(m[1]), int(m[2]), int(m[3] or 0)).isoformat()
    except ValueError:
        return None


def _amount(text: str) -> str | None:
    if _AMOUNT.match(text) is None:
        return None
    try:
        return f"{Decimal(text.replace(',', '.')):.2f}"
    except InvalidOperation:
        return None


def parse_fiscal_receipt(payload: str) -> ParsedBarcode | None:
    """The fields of a fiscal receipt QR payload, or None when it is not one."""
    parts = [p.strip() for p in payload.strip().split("*")]
    if len(parts) != _PARTS:
        return None
    device, number, day, clock, total = parts
    values = (
        device.upper() if _DEVICE.match(device.upper()) else None,
        number.upper() if _RECEIPT.match(number.upper()) else None,
        _iso_date(day),
        _iso_time(clock),
        _amount(total),
    )
    if any(v is None for v in values):
        return None
    keys = (
        ("device_number", "text", device),
        ("receipt_number", "text", number),
        ("date", "date", day),
        ("time", "text", clock),
        ("amount", "money", total),
    )
    return ParsedBarcode(
        KIND,
        tuple(
            BarcodeField(key, ftype, str(value), raw)
            for (key, ftype, raw), value in zip(keys, values, strict=True)
        ),
    )
