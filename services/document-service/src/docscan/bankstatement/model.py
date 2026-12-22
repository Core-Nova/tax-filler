"""The normalised bank statement (AF41): what camt.053, camt.052 and MT940 all become.

Money is ``Decimal`` (never float) and always in the statement's own currency; nothing is
converted. A statement is accepted only when it reconciles: opening balance plus the signed
transactions equals the closing balance, to the cent. Errors carry a code and, at most, a
statement and entry number; never a name, an account number or an amount from the file.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Any

PARSER_VERSION = "1"
MAX_BYTES = 5 * 1024 * 1024
MAX_ENTRIES = 20000
MAX_STATEMENTS = 400
FORMAT_CAMT053 = "camt.053"
FORMAT_CAMT052 = "camt.052"
FORMAT_MT940 = "mt940"


class StatementError(Exception):
    """The file is refused. ``code`` is one of ``REASONS``; ``where`` is a position, no content."""

    def __init__(self, code: str, where: str | None = None):
        super().__init__(code)
        self.code = code
        self.where = where


REASONS = (
    "statement_too_large",
    "statement_encoding",
    "statement_unsupported_format",
    "statement_malformed",
    "statement_forbidden_xml",
    "statement_invalid_iban",
    "statement_invalid_amount",
    "statement_invalid_date",
    "statement_balance_missing",
    "statement_currency_mismatch",
    "statement_balance_mismatch",
    "statement_too_many_entries",
)


@dataclass(frozen=True)
class Transaction:
    booking_date: date
    amount: Decimal  # signed: credit positive, debit negative
    currency: str
    value_date: date | None = None
    counterparty_name: str | None = None
    counterparty_iban: str | None = None
    reference: str | None = None  # end-to-end id, customer reference or the bank's own

    def entry_key(self, iban: str) -> str:
        """A stable key of a booked entry on an account: the same entry gives the same key in a
        camt.052 and in the camt.053 of that day, so a later import can be matched to an earlier
        one and counted once. Not unique inside a file (two equal payments share it)."""
        parts = (
            iban, self.booking_date.isoformat(), format(self.amount.normalize(), "f"),
            self.currency, self.value_date.isoformat() if self.value_date else "",
            self.counterparty_iban or "", self.reference or "",
        )  # fmt: skip
        return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()[:32]

    def to_json(self, iban: str | None = None) -> dict[str, Any]:
        out: dict[str, Any] = {
            "bookingDate": self.booking_date.isoformat(),
            "amount": str(self.amount),
            "currency": self.currency,
        }
        optional = {
            "valueDate": self.value_date.isoformat() if self.value_date else None,
            "counterpartyName": self.counterparty_name,
            "counterpartyIban": self.counterparty_iban,
            "reference": self.reference,
        }
        if iban:
            optional["entryKey"] = self.entry_key(iban)
        return out | {k: v for k, v in optional.items() if v is not None}


@dataclass(frozen=True)
class Statement:
    iban: str
    currency: str
    opening_balance: Decimal
    closing_balance: Decimal
    period_from: date
    period_to: date
    transactions: tuple[Transaction, ...] = ()
    statement_id: str | None = None

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {
            "iban": self.iban,
            "currency": self.currency,
            "periodFrom": self.period_from.isoformat(),
            "periodTo": self.period_to.isoformat(),
            "openingBalance": str(self.opening_balance),
            "closingBalance": str(self.closing_balance),
            "transactions": [t.to_json(self.iban) for t in self.transactions],
        }
        if self.statement_id:
            out["statementId"] = self.statement_id
        return out


@dataclass(frozen=True)
class StatementFile:
    """One uploaded file: its format and the statements in it (a camt.053 file may hold several)."""

    format: str
    statements: tuple[Statement, ...] = field(default_factory=tuple)
    skipped_pending: int | None = None  # camt.052 only: entries not booked, left out

    @property
    def transaction_count(self) -> int:
        return sum(len(s.transactions) for s in self.statements)

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {
            "format": self.format,
            "parserVersion": PARSER_VERSION,
            "statements": [s.to_json() for s in self.statements],
        }
        if self.skipped_pending is not None:
            out["skippedPending"] = self.skipped_pending
        return out


def reconcile(statement: Statement, where: str | None = None) -> None:
    """Opening plus the signed transactions must equal the closing balance; all one currency."""
    if any(t.currency != statement.currency for t in statement.transactions):
        raise StatementError("statement_currency_mismatch", where)
    total = sum((t.amount for t in statement.transactions), Decimal(0))
    if statement.opening_balance + total != statement.closing_balance:
        raise StatementError("statement_balance_mismatch", where)
