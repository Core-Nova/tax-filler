"""Which document types a person's own upload may be recognised as (TX06 to TX08).

The packs have templates for the papers of firms and for health papers too. A person's upload keeps
to the first types unless ``documents.more_types`` is on for the taxpayer: a type read from the scan
takes the document off the tile it was added to, so a photographed receipt of a donation must not
become a ``fiscal_receipt`` before the app knows what to do with it. A paper with special data
(health, or an offence, as in a ``penalty_act``) is never recognised here: health papers need the
person's consent, which this service cannot see. Such a page ends ``unknown``; the text of a health
paper is not kept either (``pipeline.readtext.carries_health_data``).
"""

from __future__ import annotations

from docscan.doctypes.registry import DocTypeRegistry
from docscan.flags import MORE_TYPES, FlagClient

FIRST_TYPES = frozenset(
    {
        "sb_45_1",
        "sb_45_5",
        "smetka_izplateni_sumi",
        "nra_income_statement",
        "invoice",
        "bank_statement",
        "payroll",
    }
)
SPECIAL = "special"  # the registry's sensitivity of health, union and criminal data


def types_to_skip(registry: DocTypeRegistry, flags: FlagClient, taxpayer: str) -> frozenset[str]:
    """The scanned types a person's upload is not recognised as. A country without a registry has
    none: every template of its packs counts."""
    scanned = [t for t in registry.types if t.state == "scanned"]
    if flags.enabled(MORE_TYPES, taxpayer):
        return frozenset(t.key for t in scanned if t.sensitivity == SPECIAL)
    return frozenset(t.key for t in scanned) - FIRST_TYPES
