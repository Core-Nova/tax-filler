"""The NRA SAF-T roll-out table of one country and edition year (``tables/<CC>/<year>.yaml``) and
the check that places a taxpayer in it (AF41 phase 2). The table is data; the code only matches
facts against it. Engineering reference, not legal advice: a phase marked ``verify`` is not
confirmed.

Thresholds and facts are ``Decimal`` in the table's own currency; nothing is converted.
"""

from __future__ import annotations

import re
from calendar import monthrange
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Self

import yaml

TABLES_DIR = Path(__file__).resolve().parent / "tables"
SIZE_CLASSES = ("micro", "small", "medium", "large")
AMOUNT_FACTS = ("netSalesRevenue", "taxesAndContributions")
PERIOD = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
PHASE_FOUND, FACTS_MISSING, UNDETERMINED = "phase_found", "facts_missing", "undetermined"


class SaftTableError(ValueError):
    """The table file is malformed."""

    @classmethod
    def not_a_decimal(cls, where: str) -> Self:
        return cls(f"{where}: not a decimal")

    @classmethod
    def bad_fact(cls, where: str) -> Self:
        return cls(f"{where}: fact must be one of {', '.join(AMOUNT_FACTS)}")

    @classmethod
    def key_required(cls, where: str) -> Self:
        return cls(f"{where}: key is required")

    @classmethod
    def bad_first_period(cls, where: str) -> Self:
        return cls(f"{where}: firstPeriod must be YYYY-MM")

    @classmethod
    def bad_size_classes(cls, where: str) -> Self:
        return cls(f"{where}: sizeClasses must be from {', '.join(SIZE_CLASSES)}")

    @classmethod
    def source_required(cls, where: str) -> Self:
        return cls(f"{where}: at least one source is required")

    @classmethod
    def phases_required(cls) -> Self:
        return cls("phases is required")

    @classmethod
    def bad_currency(cls) -> Self:
        return cls("currency must be an ISO 4217 code")

    @classmethod
    def bad_monthly_due(cls) -> Self:
        return cls("monthlyDue.monthsAfterPeriod must be an integer from 1 to 12")


@dataclass(frozen=True)
class Threshold:
    fact: str
    above: Decimal


@dataclass(frozen=True)
class Phase:
    key: str
    title: dict[str, str]
    first_period: str
    verify: bool
    size_classes: frozenset[str]
    sources: tuple[str, ...]
    vat_registered: bool | None = None
    any_of: tuple[Threshold, ...] = ()
    cut_off: str | None = None


@dataclass(frozen=True)
class SaftTable:
    country: str
    edition: int
    currency: str
    phases: tuple[Phase, ...]
    undetermined: dict[str, Any] = field(default_factory=dict)
    due_months: int | None = None  # a monthly file is due by the end of the n-th month after it

    @property
    def label(self) -> str:
        return f"{self.country}-{self.edition}"

    def due_date(self, period: str) -> date | None:
        """The last day a monthly file of ``period`` (``YYYY-MM``) may be sent; not moved off a
        weekend. None when the table names no due date."""
        if self.due_months is None:
            return None
        year, month = (int(part) for part in period.split("-"))
        years, index = divmod(month - 1 + self.due_months, 12)
        return date(year + years, index + 1, monthrange(year + years, index + 1)[1])


@dataclass(frozen=True)
class EntityFacts:
    """What the caller says about the taxpayer; None is "not given"."""

    size_class: str
    vat_registered: bool | None = None
    amounts: dict[str, Decimal] = field(default_factory=dict)


def _decimal(text: Any, where: str) -> Decimal:
    try:
        value = Decimal(str(text))
    except InvalidOperation:
        raise SaftTableError.not_a_decimal(where) from None
    if not value.is_finite() or value < 0:
        raise SaftTableError.not_a_decimal(where)
    return value


def _threshold(raw: Any, where: str) -> Threshold:
    if not isinstance(raw, dict) or raw.get("fact") not in AMOUNT_FACTS:
        raise SaftTableError.bad_fact(where)
    return Threshold(raw["fact"], _decimal(raw.get("above"), where))


def _phase(raw: Any, n: int) -> Phase:
    where = f"phases[{n}]"
    if not isinstance(raw, dict) or not raw.get("key"):
        raise SaftTableError.key_required(where)
    period = str(raw.get("firstPeriod", ""))
    classes = frozenset(str(c) for c in raw.get("sizeClasses") or ())
    if not PERIOD.match(period):
        raise SaftTableError.bad_first_period(where)
    if not classes or not classes <= set(SIZE_CLASSES):
        raise SaftTableError.bad_size_classes(where)
    if not raw.get("sources"):
        raise SaftTableError.source_required(where)
    vat = raw.get("vatRegistered")
    return Phase(
        key=str(raw["key"]),
        title={str(k): str(v) for k, v in (raw.get("title") or {}).items()},
        first_period=period,
        verify=bool(raw.get("verify", True)),
        size_classes=classes,
        sources=tuple(str(s) for s in raw["sources"]),
        vat_registered=vat if isinstance(vat, bool) else None,
        any_of=tuple(_threshold(t, f"{where}.anyOf") for t in raw.get("anyOf") or ()),
        cut_off=str(raw["cutOff"]) if raw.get("cutOff") else None,
    )


def _due_months(raw: Any) -> int | None:
    if raw is None:
        return None
    months = raw.get("monthsAfterPeriod") if isinstance(raw, dict) else None
    if not isinstance(months, int) or isinstance(months, bool) or not 1 <= months <= 12:
        raise SaftTableError.bad_monthly_due()
    return months


def parse(text: str) -> SaftTable:
    raw: Any = yaml.safe_load(text)
    if not isinstance(raw, dict) or not isinstance(raw.get("phases"), list):
        raise SaftTableError.phases_required()
    currency = str(raw.get("currency", ""))
    if not re.fullmatch(r"[A-Z]{3}", currency):
        raise SaftTableError.bad_currency()
    phases = tuple(_phase(p, n) for n, p in enumerate(raw["phases"]))
    found = raw.get("undetermined")
    undetermined: dict[str, Any] = found if isinstance(found, dict) else {}
    return SaftTable(str(raw.get("country", "")), int(raw.get("edition", 0)), currency, phases,
                     undetermined, _due_months(raw.get("monthlyDue")))  # fmt: skip


def load_table(country: str, on: date) -> SaftTable | None:
    """The table of the latest edition year not after ``on``; None when the country has none."""
    folder = TABLES_DIR / country.upper()
    years = sorted(
        int(p.stem) for p in folder.glob("*.yaml") if p.stem.isdigit() and int(p.stem) <= on.year
    )
    if not years:
        return None
    return parse((folder / f"{years[-1]}.yaml").read_text(encoding="utf-8"))


def _matches(phase: Phase, facts: EntityFacts) -> tuple[bool, list[str]]:
    """(matches, facts that are missing to decide). A phase that cannot match returns no missing."""
    if facts.size_class not in phase.size_classes:
        return False, []
    missing: list[str] = []
    if phase.vat_registered is not None:
        if facts.vat_registered is None:
            missing.append("vatRegistered")
        elif facts.vat_registered != phase.vat_registered:
            return False, []
    if phase.any_of:
        known = [t for t in phase.any_of if t.fact in facts.amounts]
        if any(facts.amounts[t.fact] > t.above for t in known):
            return not missing, missing
        if len(known) == len(phase.any_of):
            return False, []
        missing += [t.fact for t in phase.any_of if t.fact not in facts.amounts]
    return not missing, missing


def _phase_view(phase: Phase) -> dict[str, Any]:
    out: dict[str, Any] = {
        "key": phase.key,
        "title": phase.title,
        "firstPeriod": phase.first_period,
        "verify": phase.verify,
        "sources": list(phase.sources),
    }
    if phase.cut_off:
        out["cutOff"] = phase.cut_off
    return out


def assess(table: SaftTable, facts: EntityFacts) -> dict[str, Any]:
    """Which phase applies and its first period; the facts still needed when a phase could apply
    but the facts do not settle it; otherwise what the sources say (``undetermined``)."""
    head = {"table": table.label, "currency": table.currency}
    for phase in table.phases:
        matched, missing = _matches(phase, facts)
        if matched:
            return {**head, "status": PHASE_FOUND, "phase": _phase_view(phase)}
        if missing:
            return {**head, "status": FACTS_MISSING, "missing": sorted(set(missing)),
                    "couldBe": _phase_view(phase)}  # fmt: skip
    rest = table.undetermined
    return {
        **head,
        "status": UNDETERMINED,
        "noLaterThan": rest.get("noLaterThan"),
        "verify": bool(rest.get("verify", True)),
        "candidates": [{**c, "verify": True} for c in rest.get("candidates") or []],
    }
