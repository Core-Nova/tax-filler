"""Bank statement import (AF41, flag ``firm.bank_import``): deterministic parsers for camt.053
(XML) and MT940 (SWIFT text) that give one normalised, reconciled statement model. No model, no
cloud service."""

from __future__ import annotations

from .camt053 import parse_camt053
from .model import (
    FORMAT_CAMT053,
    FORMAT_MT940,
    MAX_BYTES,
    PARSER_VERSION,
    REASONS,
    Statement,
    StatementError,
    StatementFile,
    Transaction,
)
from .mt940 import parse_mt940


def parse_statement(data: bytes) -> StatementFile:
    """camt.053 when the file starts as XML, MT940 when it holds the ``:20:`` tag; else refused."""
    if len(data) > MAX_BYTES:
        raise StatementError("statement_too_large")
    head = data[:64].lstrip(b"\xef\xbb\xbf \t\r\n")
    if head.startswith(b"<"):
        return parse_camt053(data)
    if head.startswith((b":", b"{")):
        return parse_mt940(data)
    raise StatementError("statement_unsupported_format")


__all__ = [
    "FORMAT_CAMT053",
    "FORMAT_MT940",
    "MAX_BYTES",
    "PARSER_VERSION",
    "REASONS",
    "Statement",
    "StatementError",
    "StatementFile",
    "Transaction",
    "parse_camt053",
    "parse_mt940",
    "parse_statement",
]
