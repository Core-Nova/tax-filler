"""Amounts printed with a comma or a dot as the decimal mark and spaces, dots or commas between
thousands; currency text around the number is dropped. Adapters use it for ``parse_number``."""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation


def parse_amount(text: str) -> str | None:
    s = text.replace(" ", " ").replace("−", "-").strip()
    neg = s.startswith("-")
    s = re.sub(r"[^\d,.]", "", s).strip(",.")  # drops currency text such as "лв."
    if not s or not any(c.isdigit() for c in s):
        return None
    last = max(s.rfind(","), s.rfind("."))
    if last == -1:
        whole, frac = s, ""
    else:
        tail = s[last + 1 :]
        if s.count(s[last]) > 1:  # the same separator repeats: all are thousands separators
            whole, frac = re.sub(r"[,.]", "", s), ""
        else:
            whole, frac = re.sub(r"[,.]", "", s[:last]), tail
    try:
        d = Decimal(f"{whole or '0'}.{frac or '0'}")
    except InvalidOperation:
        return None
    return f"{-d if neg else d:.2f}"
