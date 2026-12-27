"""Template arithmetic checks over extracted fields."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from docscan.pipeline.expr import Expr, ExprError
from docscan.pipeline.extract import FieldResult
from docscan.pipeline.templates import CheckSpec, Template

F_CHECK_FAILED = 0.6
NO_VALUE = "a field used by this check has no value"


@dataclass(frozen=True)
class CheckOutcome:
    name: str
    status: str  # passed | failed | skipped
    fields: tuple[str, ...]
    on_fail: str
    corroborating: bool  # an equality check: a pass independently confirms the fields
    left: str | None = None
    right: str | None = None
    message: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "status": self.status,
            "fields": list(self.fields),
            "on_fail": self.on_fail,
            "left": self.left,
            "right": self.right,
            "message": self.message,
        }


def run_checks(template: Template, fields: dict[str, FieldResult]) -> list[CheckOutcome]:
    """Evaluate every check; flag involved fields (confidence x0.6, a failed entry in checks[])."""
    outcomes: list[CheckOutcome] = []
    for chk in template.checks:
        outcome = _evaluate(chk, fields)
        outcomes.append(outcome)
        if outcome.status != "skipped":
            _flag_fields(outcome, fields)
    return outcomes


def _skipped(chk: CheckSpec, message: str) -> CheckOutcome:
    equality = all(e.op == "==" for e in chk.exprs)
    return CheckOutcome(chk.name, "skipped", chk.names, chk.on_fail, equality, message=message)


def _numeric_values(names: Iterable[str], fields: dict[str, FieldResult]) -> dict[str, Decimal]:
    """The decimal value of each named field, up to the first one that has none."""
    values: dict[str, Decimal] = {}
    for n in names:
        f = fields.get(n)
        try:
            values[n] = _decimal_of(f)
        except (InvalidOperation, ValueError):
            break
    return values


def _decimal_of(field: FieldResult | None) -> Decimal:
    """The number behind a field: its decimal, or the day number of a date. InvalidOperation or
    ValueError when there is none (a day that is not in the calendar has none)."""
    if field is None or not isinstance(field.value, str):
        raise InvalidOperation
    if field.type == "date":
        return Decimal(date.fromisoformat(field.value).toordinal())
    return Decimal(field.value)


def _evaluate(chk: CheckSpec, fields: dict[str, FieldResult]) -> CheckOutcome:
    """The first comparison that holds decides; when none does, the first that could be tried."""
    if chk.when is not None and not _ticked(fields.get(chk.when)):
        return _skipped(chk, f"applies only when {chk.when} is ticked")
    tried = [_compare(chk, e, fields) for e in chk.exprs]
    for status in ("passed", "failed"):
        found = next((o for o in tried if o.status == status), None)
        if found is not None:
            return found
    return tried[0] if len(tried) == 1 else _skipped(chk, NO_VALUE)


def _compare(chk: CheckSpec, expr: Expr, fields: dict[str, FieldResult]) -> CheckOutcome:
    names = expr.names
    corroborating = expr.op == "=="
    values = _numeric_values(names, fields)
    if len(values) != len(names):
        return CheckOutcome(
            chk.name, "skipped", names, chk.on_fail, corroborating, message=NO_VALUE
        )
    try:
        left, right = expr.sides(values)
        ok = expr.evaluate(values, chk.tolerance)
    except ExprError as exc:
        return CheckOutcome(
            chk.name, "skipped", names, chk.on_fail, corroborating, message=str(exc)
        )
    status = "passed" if ok else "failed"
    # Q11a: an equality that holds only within its tolerance does not confirm the digits the
    # tolerance covers (a row read without its cents still passes a tolerance of 1)
    exact = corroborating and left == right
    return CheckOutcome(chk.name, status, names, chk.on_fail, exact, f"{left:f}", f"{right:f}")


def _flag_fields(outcome: CheckOutcome, fields: dict[str, FieldResult]) -> None:
    for n in outcome.fields:
        f = fields[n]
        f.checks.append({"name": outcome.name, "status": outcome.status})
        if outcome.status == "failed":
            f.confidence = round(f.confidence * F_CHECK_FAILED, 4)


def _ticked(f: FieldResult | None) -> bool:
    return f is not None and f.value is True


def corroborated_fields(outcomes: list[CheckOutcome]) -> set[str]:
    out: set[str] = set()
    for o in outcomes:
        if o.status == "passed" and o.corroborating:
            out.update(o.fields)
    return out
