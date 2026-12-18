"""SAF-T readiness (AF41 phase 2): the NRA roll-out table per country and edition year as data
(``tables/<CC>/<year>.yaml``) and the check that places a taxpayer in it. Knows no layer
(import-linter)."""

from .table import (
    FACTS_MISSING,
    PHASE_FOUND,
    SIZE_CLASSES,
    UNDETERMINED,
    EntityFacts,
    SaftTable,
    SaftTableError,
    assess,
    load_table,
    parse,
)

__all__ = [
    "FACTS_MISSING",
    "PHASE_FOUND",
    "SIZE_CLASSES",
    "UNDETERMINED",
    "EntityFacts",
    "SaftTable",
    "SaftTableError",
    "assess",
    "load_table",
    "parse",
]
