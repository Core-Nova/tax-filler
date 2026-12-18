"""Retention set by a firm for one entity of a client (AF28): it replaces the per-kind rules of AF11
for that entity's files, and a legal hold keeps every file of the entity whatever the rules say.

The numbers are the firm's (a closed company kept N years after its closure, for instance); no law
is coded here. ``keep_years`` counts like the kind rules: the file is kept until 31 December of
``base + keep_years``, where ``base`` is the later of the file's year and the closure year (when
the entity has one). Without ``keep_years`` the kind rule stays and ``closed_on`` only informs.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from .rules import RetentionRules

KIND, ENTITY = "kind", "entity"


@dataclass(frozen=True)
class EntityRetention:
    closed_on: date | None = None
    keep_years: int | None = None
    legal_hold: bool = False


@dataclass(frozen=True)
class Effective:
    """The day a file may go (None: no rule) and which rule says so; ``legal_hold`` overrides."""

    keep_until: date | None
    source: str
    legal_hold: bool

    def held(self, today: date) -> bool:
        if self.legal_hold:
            return True
        return self.keep_until is not None and today <= self.keep_until


def effective(
    rules: RetentionRules, kind: str | None, year: int, setting: EntityRetention | None
) -> Effective:
    """The retention of one file: the entity's own period when it has one, else its kind's."""
    hold = setting is not None and setting.legal_hold
    if setting is None or setting.keep_years is None:
        return Effective(rules.keep_until(kind, year), KIND, hold)
    base = max(year, setting.closed_on.year) if setting.closed_on else year
    return Effective(date(base + setting.keep_years, 12, 31), ENTITY, hold)
