"""camt.053 (ISO 20022 bank-to-customer statement), any version 001.02 to 001.12, namespace-aware.

Reads ``Document/BkToCstmrStmt/Stmt`` with the shared reader in ``camt.py``. Entries that are not
booked are skipped. camt.052 (intraday report) is ``camt052.py``.
"""

from __future__ import annotations

import re

from .camt import CamtKind, parse_camt, read_camt
from .model import FORMAT_CAMT053, StatementFile
from .xmlsafe import Node

CAMT053 = CamtKind(
    FORMAT_CAMT053,
    re.compile(r"^urn:iso:std:iso:20022:tech:xsd:camt\.053\.001\.(0[2-9]|1[0-2])$"),
    "BkToCstmrStmt",
    "Stmt",
    counts_skipped=False,
)


def parse_camt053(data: bytes) -> StatementFile:
    return parse_camt(data, CAMT053)


def read_camt053(root: Node) -> StatementFile:
    return read_camt(root, CAMT053)
