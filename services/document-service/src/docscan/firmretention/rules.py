"""Retention rules of one country (``rules/<CC>/v<N>.yaml``) as immutable objects.

A rule says how many full calendar years after the end of the file's year the file is kept
(``years``): the file of year Y is kept until 31 December of Y + ``years``. Kinds without a rule
(and files without a kind) are not held. The rules are engineering reference, not legal advice;
a rule marked ``verify`` has not been confirmed against the primary source.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, Self

import yaml

RULES_DIR = Path(__file__).resolve().parent / "rules"


class RetentionRulesError(ValueError):
    """The rules file is malformed."""

    @classmethod
    def kinds_required(cls) -> Self:
        return cls("kinds is required")

    @classmethod
    def years_out_of_range(cls, kind: object) -> Self:
        return cls(f"{kind}: years must be 0 to 100")


@dataclass(frozen=True)
class RetentionRule:
    kind: str
    years: int
    basis: tuple[str, ...]
    verify: bool


@dataclass(frozen=True)
class RetentionRules:
    country: str
    version: int
    rules: dict[str, RetentionRule]

    @property
    def label(self) -> str:
        return f"{self.country}-{self.version}"

    def rule_for(self, kind: str | None) -> RetentionRule | None:
        return self.rules.get(kind) if kind else None

    def keep_until(self, kind: str | None, year: int) -> date | None:
        """The last day the file of this kind and year is kept; None when no rule holds it."""
        rule = self.rule_for(kind)
        if rule is None or rule.years <= 0:
            return None
        return date(year + rule.years, 12, 31)

    def held(self, kind: str | None, year: int, today: date) -> bool:
        until = self.keep_until(kind, year)
        return until is not None and today <= until


EMPTY = RetentionRules("--", 0, {})


def parse(text: str, country: str) -> RetentionRules:
    raw: Any = yaml.safe_load(text)
    if not isinstance(raw, dict) or not isinstance(raw.get("kinds"), dict):
        raise RetentionRulesError.kinds_required()
    rules: dict[str, RetentionRule] = {}
    for kind, spec in raw["kinds"].items():
        years = spec.get("years") if isinstance(spec, dict) else None
        if not isinstance(years, int) or isinstance(years, bool) or not 0 <= years <= 100:
            raise RetentionRulesError.years_out_of_range(kind)
        basis = tuple(str(b) for b in spec.get("basis", ()))
        rules[str(kind)] = RetentionRule(str(kind), years, basis, bool(spec.get("verify", False)))
    return RetentionRules(country, int(raw.get("version", 1)), rules)


def load_rules(country: str, version: int | None = None) -> RetentionRules:
    """``rules/<CC>/v<N>.yaml`` (the highest version if ``version`` is None); no file, no rules."""
    folder = RULES_DIR / country.upper()
    if version is not None:
        path = folder / f"v{version}.yaml"
        files = [path] if path.exists() else []
    else:
        files = sorted(folder.glob("v*.yaml"), key=lambda p: int(p.stem[1:]))[-1:]
    if not files:
        return RetentionRules(country.upper(), 0, {})
    return parse(files[0].read_text(encoding="utf-8"), country.upper())
