"""Payroll and personnel documents."""

from __future__ import annotations

import random
from decimal import Decimal
from typing import Any

from .core import (
    Builder,
    Sheet,
    draw_labelled,
    fmt_money,
    make_amount,
    make_company,
    make_eik,
    make_person,
    to_cents,
)


def _payroll_values(rng: random.Random) -> dict[str, Any]:
    year, month = rng.randint(2024, 2026), rng.randint(1, 12)
    people = [
        (make_person(rng)[0], make_amount(rng, 1_100, 6_000)) for _ in range(rng.randint(2, 6))
    ]
    gross = sum((g for _, g in people), Decimal("0.00"))
    contributions = to_cents(gross * Decimal("0.1378"))
    tax = to_cents((gross - contributions) * Decimal("0.10"))
    return {
        "employer_name": make_company(rng),
        "employer_eik": make_eik(rng),
        "payroll_period": f"{month:02d}.{year}",
        "employee_count": str(len(people)),
        "gross_total": gross,
        "contributions_total": contributions,
        "tax_total": tax,
        "net_total": gross - contributions - tax,
        "_people": people,
    }


def _draw_payroll(v: dict[str, Any]) -> Sheet:
    """A payroll summary (ведомост): employer, month, one line per employee, then the totals."""
    s = Sheet()
    s.text(105, 22, "ВЕДОМОСТ ЗА ЗАПЛАТИ", 15, True, "c")
    draw_labelled(s, 34, "Наименование на работодателя:", v["employer_name"])
    draw_labelled(s, 41, "ЕИК на работодателя:", v["employer_eik"])
    draw_labelled(s, 48, "За месец:", v["payroll_period"])
    draw_labelled(s, 55, "Брой служители:", v["employee_count"])
    s.hline(15, 195, 61)
    s.text(24, 67, "Служител", 8.5, True)
    s.text(192, 67, "Брутно", 8.5, True, "r")
    y = 75.0
    for name, amount in v["_people"]:
        s.text(24, y, name, 9)
        s.text(192, y, fmt_money(amount), 9, False, "r")
        y += 7
    s.hline(15, 195, y)
    draw_labelled(s, y + 8, "Общо брутно възнаграждение:", fmt_money(v["gross_total"]), right=True)
    draw_labelled(
        s, y + 15, "Осигурителни вноски за сметка на служителите:",
        fmt_money(v["contributions_total"]), right=True,
    )  # fmt: skip
    draw_labelled(s, y + 22, "Удържан данък общо:", fmt_money(v["tax_total"]), right=True)
    draw_labelled(s, y + 29, "Общо за изплащане:", fmt_money(v["net_total"]), right=True)
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("payroll", "standard"): (_payroll_values, _draw_payroll),
}
