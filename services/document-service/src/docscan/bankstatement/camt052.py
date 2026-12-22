"""camt.052 (ISO 20022 bank-to-customer account report, intraday), versions 001.02 to 001.12.

Reads ``Document/BkToCstmrAcctRpt/Rpt`` with the shared reader in ``camt.py``. Only booked entries
are imported: a pending entry (``Sts`` PDNG, also the ``Sts/Cd`` form) can still change or vanish,
and it would be booked again in the end-of-day camt.053 of the same day, so it is skipped and
counted (``StatementFile.skipped_pending``). A report must carry an opening (``OPBD`` or ``PRCD``)
and a closing (``CLBD``) booked balance and reconcile like a statement; a report with only interim
balances (``ITBD``, ``ITAV``) is refused with ``statement_balance_missing``, never guessed.
"""

from __future__ import annotations

import re

from .camt import CamtKind, parse_camt, read_camt
from .model import FORMAT_CAMT052, StatementFile
from .xmlsafe import Node

CAMT052 = CamtKind(
    FORMAT_CAMT052,
    re.compile(r"^urn:iso:std:iso:20022:tech:xsd:camt\.052\.001\.(0[2-9]|1[0-2])$"),
    "BkToCstmrAcctRpt",
    "Rpt",
    counts_skipped=True,
)


def parse_camt052(data: bytes) -> StatementFile:
    return parse_camt(data, CAMT052)


def read_camt052(root: Node) -> StatementFile:
    return read_camt(root, CAMT052)
