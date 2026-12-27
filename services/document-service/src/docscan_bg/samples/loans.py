"""Bank papers about credit: the certificate for the young-family mortgage relief, and the
repayment plans of a loan and of a lease."""

from __future__ import annotations

import random
from datetime import date
from decimal import Decimal
from typing import Any

from .core import (
    CENT,
    Builder,
    Sheet,
    date_text,
    draw_labelled,
    fmt_money,
    make_amount,
    make_eik,
    to_cents,
)
from .trade import make_date

_LENDERS = ("Банка Образец АД", "Примерна Банка АД", "Тестов Лизинг ЕАД")


def _mortgage_values(rng: random.Random) -> dict[str, Any]:
    signed = make_date(rng, 2015, 2024)
    total = make_amount(rng, 500, 6_000)
    return {
        "bank_name": rng.choice(_LENDERS[:2]),
        "bank_eik": make_eik(rng),
        "contract_number": f"ДК-{rng.randint(10_000, 99_999)}",
        "contract_date": signed,
        "principal": make_amount(rng, 40_000, 200_000),
        "interest_on_limit": to_cents(total * Decimal(rng.randint(40, 100)) / 100),
        "interest_total": total,
        "tax_year": str(rng.randint(2025, 2026)),
    }


def _draw_mortgage(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(24, 16, v["bank_name"], 11, True)
    s.text(24, 22, f"ЕИК на банката: {v['bank_eik']}", 9)
    s.text(105, 36, "УДОСТОВЕРЕНИЕ", 15, True, "c")
    s.text(105, 43, "за платени лихви по ипотечен кредит", 10, False, "c")
    y = s.rows(
        58,
        (
            ("Договор за кредит №:", v["contract_number"]),
            ("Дата на сключване:", date_text(v["contract_date"])),
            ("За данъчна година:", v["tax_year"]),
        ),
    )
    s.amounts(
        y + 4,
        (
            ("Размер на главницата:", v["principal"]),
            ("Платени лихви върху първата част от главницата:", v["interest_on_limit"]),
            ("Всички платени лихви за годината:", v["interest_total"]),
        ),
    )
    return s


PLAN_ROWS = 12
_PLAN = (("due", "Дата на вноска", 24, "l"), ("principal", "Главница", 92, "r"),
         ("interest", "Лихва", 116, "r"), ("payment", "Месечна вноска", 156, "r"),
         ("balance", "Остатък", 190, "r"))  # fmt: skip
_LEASE = (("due", "Дата на вноска", 20, "l"), ("principal", "Главница", 84, "r"),
          ("interest", "Лихва", 108, "r"), ("vat", "ДДС", 132, "r"),
          ("payment", "Месечна вноска", 164, "r"), ("balance", "Остатък", 194, "r"))  # fmt: skip


def _plan_values(rng: random.Random, vat_rate: Decimal | None) -> dict[str, Any]:
    months, part = rng.randint(4, PLAN_ROWS), make_amount(rng, 80, 900)
    balance, year = part * months, rng.randint(2025, 2026)
    rate = Decimal(rng.randint(20, 90)) / 10_000
    values: dict[str, Any] = {"loan_ref": f"ДК-{rng.randint(1_000, 99_999)}", "amount": balance}
    sums = {"principal": Decimal("0.00"), "interest": Decimal("0.00"), "payment": Decimal("0.00")}
    for n in range(1, months + 1):
        interest = to_cents(balance * rate)
        vat = to_cents(part * vat_rate) if vat_rate is not None else Decimal("0.00")
        balance -= part
        row = {
            "principal": part,
            "interest": interest,
            "payment": part + interest + vat,
            "balance": balance.quantize(CENT),
        }
        if vat_rate is not None:
            row["vat"] = vat
        values |= {f"row_{n}_due": date(year, n, 15)}
        values |= {f"row_{n}_{k}": x for k, x in row.items()}
        sums = {k: x + row[k] for k, x in sums.items()}
    return values | {f"{k}_total": x for k, x in sums.items()} | {"_lender": rng.choice(_LENDERS)}


def _loan_values(rng: random.Random) -> dict[str, Any]:
    return _plan_values(rng, None)


def _lease_values(rng: random.Random) -> dict[str, Any]:
    return _plan_values(rng, Decimal("0.20"))


def _draw_plan(title: str, v: dict[str, Any], columns: tuple[Any, ...]) -> Sheet:
    s = Sheet()
    s.text(24, 14, v["_lender"], 10, True)
    s.text(105, 26, title, 15, True, "c")
    s.rows(38, (("По договор №:", v["loan_ref"]),))
    draw_labelled(s, 45, "Размер на финансирането:", fmt_money(v["amount"]))
    y = 60.0
    for _, caption, x, align in columns:
        s.text(x, y, caption, 9, True, align)
    s.hline(18, 196, y + 2.5)
    for n in range(1, PLAN_ROWS + 1):
        if f"row_{n}_due" not in v:
            break
        y += 7.5
        for key, _, x, align in columns:
            raw = v[f"row_{n}_{key}"]
            shown = date_text(raw) if isinstance(raw, date) else fmt_money(raw)
            s.text(x, y, shown, 10, False, align)
    s.hline(18, 196, y + 3)
    s.amounts(
        y + 12,
        (
            ("Всичко главници:", v["principal_total"]),
            ("Всичко лихви:", v["interest_total"]),
            ("Всичко вноски:", v["payment_total"]),
        ),
    )
    return s


def _draw_loan(v: dict[str, Any]) -> Sheet:
    return _draw_plan("ПОГАСИТЕЛЕН ПЛАН", v, _PLAN)


def _draw_lease(v: dict[str, Any]) -> Sheet:
    return _draw_plan("ПЛАН НА ЛИЗИНГОВИТЕ ВНОСКИ", v, _LEASE)


BUILDERS: dict[tuple[str, str], Builder] = {
    ("mortgage_bank_certificate", "standard"): (_mortgage_values, _draw_mortgage),
    ("loan_schedule", "standard"): (_loan_values, _draw_loan),
    ("lease_schedule", "standard"): (_lease_values, _draw_lease),
}
