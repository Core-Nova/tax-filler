"""Bank and cash documents. IBANs carry the reserved TEST bank code only."""

from __future__ import annotations

import random
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from .core import (
    Builder,
    Sheet,
    date_text,
    draw_labelled,
    fmt_money,
    make_amount,
    make_company,
    make_eik,
    make_iban,
)

_BANKS = ("Тестова Банка АД", "Примерна Банка АД", "Образцова Банка АД")


_TRANSFERS = ("Превод от клиент", "Превод към доставчик", "Такса обслужване", "Вноска в брой")


def _bank_statement_values(rng: random.Random) -> dict[str, Any]:
    year, month = rng.randint(2024, 2026), rng.randint(1, 12)
    opening = make_amount(rng, 0, 60_000)
    moves = [(rng.choice(_TRANSFERS), make_amount(rng, 5, 8_000)) for _ in range(rng.randint(2, 6))]
    debit = sum((a for t, a in moves if "към" in t or "Такса" in t), Decimal("0.00"))
    credit = sum((a for t, a in moves if not ("към" in t or "Такса" in t)), Decimal("0.00"))
    return {
        "account_holder": make_company(rng),
        "iban": make_iban(rng),
        "period_from": date(year, month, 1),
        "period_to": date(year, month, 28),
        "opening_balance": opening,
        "total_debit": debit,
        "total_credit": credit,
        "closing_balance": opening + credit - debit,
        "_bank": rng.choice(_BANKS),
        "_moves": moves,
    }


def _draw_bank_statement(v: dict[str, Any]) -> Sheet:
    """A monthly statement: bank, holder, IBAN, period, movements, then the balances."""
    s = Sheet()
    s.text(20, 18, v["_bank"], 11, True)
    s.text(105, 32, "ИЗВЛЕЧЕНИЕ ПО СМЕТКА", 15, True, "c")
    draw_labelled(s, 44, "Титуляр:", v["account_holder"])
    draw_labelled(s, 51, "IBAN:", v["iban"])
    draw_labelled(s, 58, "Период от:", date_text(v["period_from"]))
    draw_labelled(s, 65, "Период до:", date_text(v["period_to"]))
    draw_labelled(s, 76, "Начално салдо:", fmt_money(v["opening_balance"]), right=True)
    s.hline(15, 195, 82)
    s.text(24, 88, "Движения по сметката", 8.5, True)
    y = 96.0
    for text, amount in v["_moves"]:
        s.text(24, y, text, 9)
        s.text(192, y, fmt_money(amount), 9, False, "r")
        y += 7
    s.hline(15, 195, y)
    draw_labelled(s, y + 8, "Общо дебит:", fmt_money(v["total_debit"]), right=True)
    draw_labelled(s, y + 15, "Общо кредит:", fmt_money(v["total_credit"]), right=True)
    draw_labelled(s, y + 22, "Крайно салдо:", fmt_money(v["closing_balance"]), right=True)
    return s


_REASONS = ("Плащане по фактура", "Наем за месеца", "Аванс по договор", "Доставка на материали")


def _payment_values(rng: random.Random) -> dict[str, Any]:
    return {
        "payer_name": make_company(rng),
        "payer_iban": make_iban(rng),
        "payee_name": make_company(rng),
        "payee_iban": make_iban(rng),
        "amount": make_amount(rng, 5, 9_000),
        "currency": rng.choice(("EUR", "EUR", "BGN")),
        "reason": rng.choice(_REASONS),
        "executed_on": date(rng.randint(2025, 2026), rng.randint(1, 12), rng.randint(1, 28)),
        "status": "Изпълнено",
        "_bank": rng.choice(_BANKS),
    }


def _draw_payment(v: dict[str, Any]) -> Sheet:
    """The printout of a credit transfer from internet banking."""
    s = Sheet()
    s.text(24, 16, v["_bank"], 10, True)
    s.text(105, 28, "ПЛАТЕЖНО НАРЕЖДАНЕ", 15, True, "c")
    s.text(105, 34, "за кредитен превод", 10, False, "c")
    s.hline(15, 195, 40)
    s.rows(48, (("Наредител:", v["payer_name"]), ("IBAN на наредителя:", v["payer_iban"])))
    s.hline(15, 195, 60)
    s.rows(68, (("Получател:", v["payee_name"]), ("IBAN на получателя:", v["payee_iban"])))
    s.hline(15, 195, 80)
    s.rows(
        88,
        (
            ("Сума на превода:", f"{fmt_money(v['amount'])}"),
            ("Валута:", v["currency"]),
            ("Основание за плащане:", v["reason"]),
            ("Дата на изпълнение:", date_text(v["executed_on"])),
            ("Статус:", v["status"]),
        ),
    )
    return s


_TAX_CODES = ("110000", "112000", "551111", "560101", "580300")


def _budget_values(rng: random.Random) -> dict[str, Any]:
    year, month = rng.randint(2025, 2026), rng.randint(1, 12)
    start = date(year, month, 1)
    end = (start + timedelta(days=32)).replace(day=1) - timedelta(days=1)
    return {
        "payer_name": make_company(rng),
        "payer_iban": make_iban(rng),
        "payee_name": "Приходна агенция Образец",
        "payee_iban": make_iban(rng),
        "amount": make_amount(rng, 10, 6_000),
        "currency": "EUR",
        "payment_code": rng.choice(_TAX_CODES),
        "debtor_eik": make_eik(rng),
        "period_from": start,
        "period_to": end,
        "executed_on": end + timedelta(days=rng.randint(1, 25)),
        "_bank": rng.choice(_BANKS),
    }


def _draw_budget(v: dict[str, Any]) -> Sheet:
    """A payment of tax or social insurance: with a payment code, a period and the debtor."""
    s = Sheet()
    s.text(24, 16, v["_bank"], 10, True)
    s.text(105, 28, "ПЛАТЕЖНО НАРЕЖДАНЕ", 15, True, "c")
    s.text(105, 34, "за плащане от/към бюджета", 10, False, "c")
    s.rows(
        46,
        (
            ("Наредител:", v["payer_name"]),
            ("IBAN на наредителя:", v["payer_iban"]),
            ("Получател:", v["payee_name"]),
            ("IBAN на получателя:", v["payee_iban"]),
            ("Вид плащане:", v["payment_code"]),
            ("Сума на превода:", fmt_money(v["amount"])),
            ("Валута:", v["currency"]),
            ("ЕИК на задълженото лице:", v["debtor_eik"]),
            ("Период от:", date_text(v["period_from"])),
            ("Период до:", date_text(v["period_to"])),
            ("Дата на изпълнение:", date_text(v["executed_on"])),
        ),
    )
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("bank_statement", "standard"): (_bank_statement_values, _draw_bank_statement),
    ("payment_order", "transfer"): (_payment_values, _draw_payment),
    ("payment_order", "budget"): (_budget_values, _draw_budget),
}
