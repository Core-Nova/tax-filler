"""The NRA statement of income (K18): person, year and one table line per payer."""

from __future__ import annotations

import random
from datetime import date
from decimal import Decimal
from typing import Any

from .core import (
    Builder,
    SampleDoc,
    Sheet,
    date_text,
    draw_labelled,
    expected_fields,
    fmt_money,
    make_amount,
    make_company,
    make_egn,
    make_eik,
    make_lnch,
    make_person,
    render_pdf,
    to_cents,
)

NRA_TITLE = "СПРАВКА ЗА ДОХОДИТЕ"


NRA_SUBTITLE = "Данни от НАП за предварително попълване на декларацията по чл. 50 от ЗДДФЛ"


NRA_MAX_ROWS = 8  # rows the template reads


NRA_CODES = ("101", "101", "101", "102", "301", "306", "307", "3061", "401", "603")


# key, header, x in mm, alignment (values share the header's edge); a synthetic layout
NRA_COLUMNS = (
    ("payer_name", "Наименование на платеца", 16.0, "l"),
    ("payer_eik", "ЕИК на платеца", 62.0, "l"),
    ("income_code", "Код на дохода", 92.0, "l"),
    ("amount", "Облагаем доход", 138.0, "r"),
    ("contributions", "Осигуровки", 163.0, "r"),
    ("tax_withheld", "Удържан данък", 196.0, "r"),
)


def _nra_row(rng: random.Random) -> dict[str, Any]:
    code = rng.choice(NRA_CODES)
    amount = make_amount(rng, 500, 45_000)
    contributions = (
        to_cents(amount * Decimal("0.1378")) if code in ("101", "102") else Decimal("0.00")
    )
    tax = to_cents((amount - contributions) * Decimal("0.10")) - Decimal(rng.randint(0, 20))
    return {
        "payer_name": make_company(rng),
        "payer_eik": make_eik(rng),
        "income_code": code,
        "amount": amount,
        "contributions": contributions,
        "tax_withheld": max(tax, Decimal("0.00")),
    }


def _nra_values(rng: random.Random) -> dict[str, Any]:
    name, female = make_person(rng)
    year = rng.randint(2024, 2025)
    values: dict[str, Any] = {
        "person_name": name,
        "person_egn": make_lnch(rng) if rng.random() < 0.1 else make_egn(rng, female=female),
        "tax_year": str(year),
        "statement_date": date(year + 1, rng.randint(3, 4), rng.randint(1, 28)),
    }
    for n in range(1, rng.randint(1, 4) + 1):
        for key, value in _nra_row(rng).items():
            values[f"row_{n}_{key}"] = value
    return values


def _draw_nra(v: dict[str, Any]) -> Sheet:
    """The statement: person, year, date of issue, then one table line per payer row."""
    s = Sheet()
    s.text(105, 22, NRA_TITLE, 15, True, "c")
    s.text(105, 29, NRA_SUBTITLE, 8.5, False, "c")
    draw_labelled(s, 42, "Собствено име, презиме и фамилно име:", v["person_name"])
    draw_labelled(s, 49, "ЕГН/ЛН/ЛНЧ:", v["person_egn"])
    draw_labelled(s, 56, "Данъчна година:", v["tax_year"])
    draw_labelled(s, 63, "Дата на справката:", date_text(v["statement_date"]))
    for _, caption, x, align in NRA_COLUMNS:
        s.text(x, 80, caption, 7.5, True, align)
    s.hline(14, 198, 82.5)
    y = 89.0
    for n in range(1, NRA_MAX_ROWS + 1):
        if f"row_{n}_payer_eik" not in v:
            break
        for key, _, x, align in NRA_COLUMNS:
            raw = v[f"row_{n}_{key}"]
            s.text(x, y, fmt_money(raw) if isinstance(raw, Decimal) else raw, 8, False, align)
        y += 7
    s.hline(14, 198, y - 3)
    return s


def make_nra_statement(values: dict[str, Any]) -> SampleDoc:
    """A statement from explicit values (tests: more rows than the template reads, odd rows)."""
    return SampleDoc(
        "nra_income_statement", "standard", expected_fields(values), render_pdf(_draw_nra(values))
    )


BUILDERS: dict[tuple[str, str], Builder] = {
    ("nra_income_statement", "standard"): (_nra_values, _draw_nra),
}
