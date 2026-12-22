"""Shared reader of the ISO 20022 account statement and report messages (AF41): camt.053
(``BkToCstmrStmt/Stmt``, end of day) and camt.052 (``BkToCstmrAcctRpt/Rpt``, intraday). The two
differ in the container, the item element and the namespace; the entries, balances and counterparty
are read by the same code. ``CamtKind`` names those differences.

Reads the account IBAN, the opening (``OPBD``, else ``PRCD``) and closing (``CLBD``) balances, and
each ``Ntry`` as one transaction (amount signed by ``CdtDbtInd``; a reversal ``RvslInd`` flips the
sign). The counterparty is the debtor of a credit and the creditor of a debit, taken from the first
``TxDtls``. Entries that are not booked (``Sts`` other than ``BOOK``) are skipped; a camt.052 file
reports how many. Interim balances (``ITBD``, ``ITAV``) are never used. The result must reconcile.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from .model import (
    MAX_ENTRIES,
    MAX_STATEMENTS,
    Statement,
    StatementError,
    StatementFile,
    Transaction,
    reconcile,
)
from .values import amount, clean_text, currency, iso_date, other_iban, own_iban
from .xmlsafe import Node, parse_xml

_OPENING = ("OPBD", "PRCD")


@dataclass(frozen=True)
class CamtKind:
    format: str
    namespace: re.Pattern[str]
    container: str  # BkToCstmrStmt or BkToCstmrAcctRpt
    item: str  # Stmt or Rpt
    counts_skipped: bool  # the file reports its not-booked entries (camt.052)


def matches(root: Node, kind: CamtKind) -> bool:
    return root.name == "Document" and kind.namespace.match(root.ns) is not None


def read_camt(root: Node, kind: CamtKind) -> StatementFile:
    """The statements of a parsed document; refused as unsupported when it is not ``kind``."""
    if not matches(root, kind):
        raise StatementError("statement_unsupported_format")
    container = root.find(kind.container)
    stmts = container.findall(kind.item) if container else []
    if not stmts:
        raise StatementError("statement_malformed")
    if len(stmts) > MAX_STATEMENTS:
        raise StatementError("statement_too_many_entries")
    entries = sum(len(s.findall("Ntry")) for s in stmts)
    if entries > MAX_ENTRIES:
        raise StatementError("statement_too_many_entries")
    statements = tuple(_statement(s, f"stmt {n}") for n, s in enumerate(stmts, 1))
    skipped = sum(_not_booked(s) for s in stmts) if kind.counts_skipped else None
    return StatementFile(kind.format, statements, skipped)


def parse_camt(data: bytes, kind: CamtKind) -> StatementFile:
    return read_camt(parse_xml(data), kind)


def _not_booked(stmt: Node) -> int:
    return sum(1 for e in stmt.findall("Ntry") if (_status(e) or "BOOK") != "BOOK")


def _signed(node: Node, where: str) -> tuple[Decimal, str]:
    """``Amt`` with ``Ccy`` and ``CdtDbtInd`` (``CRDT`` positive, ``DBIT`` negative)."""
    amt = node.find("Amt")
    value = amount(amt.text if amt else None, where)
    cur = currency(amt.attrs.get("Ccy") if amt else None, where)
    indicator = node.value("CdtDbtInd")
    if indicator not in ("CRDT", "DBIT"):
        raise StatementError("statement_invalid_amount", where)
    return (value if indicator == "CRDT" else -value), cur


def _balance(stmt: Node, codes: tuple[str, ...], where: str) -> tuple[Decimal, str, date | None]:
    for code in codes:
        for bal in stmt.findall("Bal"):
            if bal.value("Tp", "CdOrPrtry", "Cd") == code:
                value, cur = _signed(bal, where)
                dt = bal.find("Dt")
                when = iso_date(dt.value("Dt") or dt.value("DtTm"), where) if dt else None
                return value, cur, when
    raise StatementError("statement_balance_missing", where)


def _statement(stmt: Node, where: str) -> Statement:
    acct = stmt.find("Acct", "Id")
    iban = own_iban(acct.value("IBAN") if acct else None, where)
    opening, cur_open, open_date = _balance(stmt, _OPENING, where)
    closing, cur_close, close_date = _balance(stmt, ("CLBD",), where)
    if cur_open != cur_close:
        raise StatementError("statement_currency_mismatch", where)
    ntries = [e for e in stmt.findall("Ntry") if (_status(e) or "BOOK") == "BOOK"]
    txs = tuple(_transaction(e, f"{where} entry {n}") for n, e in enumerate(ntries, 1))
    start, end = _period(stmt, txs, (open_date, close_date), where)
    result = Statement(
        iban, cur_open, opening, closing, start, end, txs,
        statement_id=clean_text(stmt.value("Id"), 35),
    )  # fmt: skip
    reconcile(result, where)
    return result


def _status(entry: Node) -> str | None:
    """``Sts`` is a code (camt.053.001.02 to 07) or holds ``Cd`` (from 08)."""
    sts = entry.find("Sts")
    if sts is None:
        return None
    return sts.value("Cd") or (sts.text.strip() or None)


def _period(
    stmt: Node, txs: tuple[Transaction, ...], bounds: tuple[date | None, date | None], where: str
) -> tuple[date, date]:
    span = stmt.find("FrToDt")
    if span is not None:
        start = iso_date(span.value("FrDtTm") or span.value("FrDt"), where)
        end = iso_date(span.value("ToDtTm") or span.value("ToDt"), where)
        return start, end
    days = [t.booking_date for t in txs] + [d for d in bounds if d is not None]
    if not days:
        raise StatementError("statement_invalid_date", where)
    return min(days), max(days)


def _day(parent: Node | None, where: str) -> date | None:
    if parent is None:
        return None
    text = parent.value("Dt") or parent.value("DtTm")
    return iso_date(text, where) if text else None


def _transaction(entry: Node, where: str) -> Transaction:
    value, cur = _signed(entry, where)
    if entry.value("RvslInd") == "true":
        value = -value
    booked = _day(entry.find("BookgDt"), where) or _day(entry.find("ValDt"), where)
    if booked is None:
        raise StatementError("statement_invalid_date", where)
    details = entry.find("NtryDtls", "TxDtls")
    name, iban = _counterparty(details, value)
    return Transaction(
        booking_date=booked,
        amount=value,
        currency=cur,
        value_date=_day(entry.find("ValDt"), where),
        counterparty_name=name,
        counterparty_iban=iban,
        reference=_reference(entry, details),
    )


def _counterparty(details: Node | None, value: Decimal) -> tuple[str | None, str | None]:
    if details is None:
        return None, None
    side = "Dbtr" if value > 0 else "Cdtr"
    party = details.find("RltdPties", side)
    account = details.find("RltdPties", f"{side}Acct", "Id")
    name = clean_text(party.value("Nm") if party else None)
    iban = other_iban(account.value("IBAN") if account else None)
    return name, iban


def _reference(entry: Node, details: Node | None) -> str | None:
    candidates = [
        details.value("Refs", "EndToEndId") if details else None,
        details.value("Refs", "AcctSvcrRef") if details else None,
        entry.value("AcctSvcrRef"),
        entry.value("NtryRef"),
    ]
    for item in candidates:
        if item and item != "NOTPROVIDED":
            return clean_text(item, 35)
    return None
