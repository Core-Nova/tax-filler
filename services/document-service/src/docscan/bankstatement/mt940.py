"""MT940 (SWIFT customer statement message), as banks export it to files.

Reads the tags ``:20:`` (reference), ``:25:`` (account, an IBAN with an optional ``/CUR``),
``:28C:``, ``:60F:`` / ``:60M:`` (opening balance), ``:61:`` (statement line), ``:86:``
(information to the account owner) and ``:62F:`` / ``:62M:`` (closing balance); ``:64:`` and
``:65:`` are ignored. A message may sit in SWIFT blocks (``{1:...}{4: ... -}``) and a file may
hold several messages. Amounts have a decimal comma. The ``:86:`` layout differs between banks: a
structured ``?NN`` form is read for the name (``?32`` / ``?33``) and IBAN (``?31``); otherwise the
first valid IBAN in the text is the counterparty's and the name is left empty. Checked against
synthetic files only (``[verify]`` against real bank exports).
"""

from __future__ import annotations

import re
from datetime import date
from decimal import Decimal

from .model import (
    FORMAT_MT940,
    MAX_ENTRIES,
    MAX_STATEMENTS,
    Statement,
    StatementError,
    StatementFile,
    Transaction,
    reconcile,
)
from .values import clean_text, other_iban, own_iban

_TAG = re.compile(r"^:(\d{2}[A-Z]?):", re.MULTILINE)
_BALANCE = re.compile(r"^([CD])(\d{6})([A-Z]{3})(\d{1,15},\d{0,5})$")
_LINE = re.compile(
    r"^(\d{6})(\d{4})?(RC|RD|C|D)[A-Z]?(\d{1,15},\d{0,5})([A-Z][A-Z0-9]{3})(.*?)(?://(.*))?$", re.S
)
_IBAN_IN_TEXT = re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b")


def parse_mt940(data: bytes) -> StatementFile:
    text = _decode(data)
    messages = _messages(text)
    if not messages:
        raise StatementError("statement_malformed")
    if len(messages) > MAX_STATEMENTS or text.count("\n:61:") > MAX_ENTRIES:
        raise StatementError("statement_too_many_entries")
    return StatementFile(
        FORMAT_MT940, tuple(_statement(m, f"message {n}") for n, m in enumerate(messages, 1))
    )


def _decode(data: bytes) -> str:
    if b"\x00" in data:
        raise StatementError("statement_encoding")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise StatementError("statement_encoding") from None
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _messages(text: str) -> list[list[tuple[str, str]]]:
    """Each message as its ``(tag, value)`` list; a new message starts at every ``:20:``."""
    body = re.sub(r"\{[1-3,5]:[^}]*\}", "", text)  # SWIFT blocks 1, 2, 3 and 5
    body = body.replace("{4:", "\n").replace("-}", "\n")
    body = re.sub(r"^-[ \t]*$", "", body, flags=re.MULTILINE)  # the message terminator
    body = body.replace("}", "") if "{4:" in text else body
    matches = list(_TAG.finditer(body))
    messages: list[list[tuple[str, str]]] = []
    for i, m in enumerate(matches):
        end = matches[i + 1].start() if i + 1 < len(matches) else len(body)
        value = body[m.end() : end].strip("\n")
        if m[1] == "20":
            messages.append([])
        if messages:
            messages[-1].append((m[1], value))
    return messages


def _two_digit_date(text: str, where: str) -> date:
    try:
        return date(2000 + int(text[:2]), int(text[2:4]), int(text[4:6]))
    except ValueError:
        raise StatementError("statement_invalid_date", where) from None


def _comma_amount(text: str, where: str) -> Decimal:
    whole, _, frac = text.partition(",")
    if not whole.isdigit() or (frac and not frac.isdigit()):
        raise StatementError("statement_invalid_amount", where)
    return Decimal(f"{whole}.{frac or '0'}")


def _balance(value: str, where: str) -> tuple[Decimal, str, date]:
    m = _BALANCE.match(value.strip())
    if m is None:
        raise StatementError("statement_invalid_amount", where)
    amt = _comma_amount(m[4], where)
    return (amt if m[1] == "C" else -amt), m[3], _two_digit_date(m[2], where)


def _statement(tags: list[tuple[str, str]], where: str) -> Statement:
    one = {t: v for t, v in tags if t in ("25", "28C", "60F", "60M", "62F", "62M")}
    account = one.get("25")
    opening = one.get("60F") or one.get("60M")
    closing = one.get("62F") or one.get("62M")
    if account is None:
        raise StatementError("statement_invalid_iban", where)
    if opening is None or closing is None:
        raise StatementError("statement_balance_missing", where)
    iban = own_iban(account.split("/")[0].strip().split()[0] if account.strip() else "", where)
    open_amt, cur, open_day = _balance(opening, where)
    close_amt, cur_close, close_day = _balance(closing, where)
    if cur != cur_close:
        raise StatementError("statement_currency_mismatch", where)
    txs = tuple(_transactions(tags, cur, where))
    days = [t.booking_date for t in txs] + [open_day, close_day]
    result = Statement(
        iban, cur, open_amt, close_amt, min(days), max(days), txs,
        statement_id=clean_text(next((v for t, v in tags if t == "20"), None), 35),
    )  # fmt: skip
    reconcile(result, where)
    return result


def _transactions(tags: list[tuple[str, str]], cur: str, where: str) -> list[Transaction]:
    out: list[Transaction] = []
    for index, (tag, value) in enumerate(tags):
        if tag != "61":
            continue
        info = tags[index + 1][1] if index + 1 < len(tags) and tags[index + 1][0] == "86" else ""
        out.append(_transaction(value, info, cur, f"{where} entry {len(out) + 1}"))
    return out


def _booking_day(value: date, mmdd: str | None, where: str) -> date:
    """The entry date has no year: take the one that puts it closest to the value date."""
    if not mmdd:
        return value
    best: date | None = None
    for year in (value.year - 1, value.year, value.year + 1):
        try:
            candidate = date(year, int(mmdd[:2]), int(mmdd[2:]))
        except ValueError:
            continue
        if best is None or abs((candidate - value).days) < abs((best - value).days):
            best = candidate
    if best is None:
        raise StatementError("statement_invalid_date", where)
    return best


def _transaction(line: str, info: str, cur: str, where: str) -> Transaction:
    m = _LINE.match(line.partition("\n")[0].strip())
    if m is None:
        raise StatementError("statement_malformed", where)
    value_day = _two_digit_date(m[1], where)
    sign = Decimal(1) if m[3] in ("C", "RD") else Decimal(-1)  # a reversal of a debit is a credit
    amt = sign * _comma_amount(m[4], where)
    name, iban = _party(info)
    reference = clean_text(m[6], 35)
    if reference in (None, "NONREF"):
        reference = clean_text(m[7], 35)
    return Transaction(
        booking_date=_booking_day(value_day, m[2], where),
        amount=amt,
        currency=cur,
        value_date=value_day,
        counterparty_name=name,
        counterparty_iban=iban,
        reference=reference,
    )


def _party(info: str) -> tuple[str | None, str | None]:
    """Name and IBAN from an ``:86:`` field (structured ``?NN`` form, else any IBAN in the text)."""
    if "?" in info:
        subs: dict[str, str] = {}
        for part in info.replace("\n", "").split("?")[1:]:
            subs.setdefault(part[:2], "")
            subs[part[:2]] += part[2:]
        name = clean_text(" ".join(filter(None, (subs.get("32"), subs.get("33")))))
        iban = other_iban(subs.get("31", "")) or _first_iban(info)
        return name, iban
    return None, _first_iban(info)


def _first_iban(text: str) -> str | None:
    for found in _IBAN_IN_TEXT.findall(text.replace("\n", " ").upper()):
        iban = other_iban(found)
        if iban:
            return iban
    return None
