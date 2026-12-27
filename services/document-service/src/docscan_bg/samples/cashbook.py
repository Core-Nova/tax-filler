"""Papers of the cash desk and of the books: the cash orders and the trial balance."""

from __future__ import annotations

import random
from decimal import Decimal
from typing import Any

from .core import (
    A4_LANDSCAPE,
    A5_LANDSCAPE,
    Builder,
    Sheet,
    date_text,
    fmt_money,
    make_amount,
    make_company,
    make_eik,
    make_person,
)
from .trade import make_date

_REASONS = ("захранване на касата", "командировъчни", "канцеларски материали", "аванс")


def _order_values(rng: random.Random, person: str) -> dict[str, Any]:
    return {
        "doc_number": str(rng.randint(1, 2_000)),
        "doc_date": make_date(rng),
        "issuer_name": make_company(rng),
        "issuer_eik": make_eik(rng),
        person: make_person(rng)[0],
        "amount": make_amount(rng, 5, 4_000),
        "currency": "EUR",
        "reason": rng.choice(_REASONS),
    }


def _receipt_values(rng: random.Random) -> dict[str, Any]:
    return _order_values(rng, "received_from")


def _payment_values(rng: random.Random) -> dict[str, Any]:
    return _order_values(rng, "paid_to")


def _draw_order(title: str, person: tuple[str, str], v: dict[str, Any]) -> Sheet:
    s = Sheet(size=A5_LANDSCAPE)
    s.text(24, 14, f"Фирма: {v['issuer_name']}", 10)
    s.text(24, 20, f"ЕИК на фирмата: {v['issuer_eik']}", 10)
    heading = f"{title} № {v['doc_number']} / {date_text(v['doc_date'])}"
    s.text(105, 36, heading, 13, True, "c")
    label, key = person
    y = s.rows(
        50,
        (
            (label, v[key]),
            ("Сума с цифри:", fmt_money(v["amount"])),
            ("Валута:", v["currency"]),
            ("Основание:", v["reason"]),
        ),
        9.0,
    )
    s.text(24, y + 16, "Касиер: ................", 9)
    s.text(120, y + 16, "Главен счетоводител: ................", 9)
    return s


def _draw_receipt(v: dict[str, Any]) -> Sheet:
    return _draw_order("ПРИХОДЕН КАСОВ ОРДЕР", ("Получено от:", "received_from"), v)


def _draw_payment(v: dict[str, Any]) -> Sheet:
    return _draw_order("РАЗХОДЕН КАСОВ ОРДЕР", ("Да се брои на:", "paid_to"), v)


_ACCOUNTS = (("101", "Основен капитал"), ("401", "Доставчици"), ("411", "Клиенти"),
             ("453", "Разчети за ДДС"), ("501", "Каса"), ("503", "Разплащателна сметка"),
             ("602", "Разходи за външни услуги"), ("703", "Приходи от услуги"))  # fmt: skip
_PAIRS = ("opening", "turnover", "closing")
_X = {"opening": (120.0, 146.0), "turnover": (176.0, 204.0), "closing": (234.0, 264.0)}


def _trial_values(rng: random.Random) -> dict[str, Any]:
    """Half of the accounts carry debit balances, half credit ones, equal in pairs."""
    lines = []
    totals = dict.fromkeys(_PAIRS, Decimal("0.00"))
    for i in range(0, len(_ACCOUNTS), 2):
        amounts = {pair: make_amount(rng, 100, 60_000) for pair in _PAIRS}
        lines += [(_ACCOUNTS[i], 0, amounts), (_ACCOUNTS[i + 1], 1, amounts)]
        totals = {pair: totals[pair] + amounts[pair] for pair in _PAIRS}
    start = make_date(rng).replace(month=1, day=1)
    return {
        "issuer_name": make_company(rng),
        "issuer_eik": make_eik(rng),
        "period_from": start,
        "period_to": start.replace(month=12, day=31),
        **{f"{pair}_debit": totals[pair] for pair in _PAIRS},
        **{f"{pair}_credit": totals[pair] for pair in _PAIRS},
        "_lines": lines,
    }


def _draw_trial(v: dict[str, Any]) -> Sheet:
    s = Sheet(size=A4_LANDSCAPE)
    s.text(148, 16, "ОБОРОТНА ВЕДОМОСТ", 15, True, "c")
    s.text(24, 28, f"Предприятие: {v['issuer_name']}", 10)
    s.text(24, 34, f"ЕИК на предприятието: {v['issuer_eik']}", 10)
    s.text(150, 28, f"Период от: {date_text(v['period_from'])}", 10)
    s.text(150, 34, f"Период до: {date_text(v['period_to'])}", 10)
    s.text(24, 48, "Сметка", 9, True)
    heads = (("opening", "Нач. дебит", "Нач. кредит"),
             ("turnover", "Оборот дебит", "Оборот кредит"),
             ("closing", "Крайно дебит", "Крайно кредит"))  # fmt: skip
    for pair, *captions in heads:
        for x, caption in zip(_X[pair], captions, strict=True):
            s.text(x, 48, caption, 8.5, True, "r")
    s.hline(20, 268, 51)
    y = 58.0
    for (number, name), side, amounts in v["_lines"]:
        s.text(24, y, f"{number} {name}", 9)
        for pair in _PAIRS:
            s.text(_X[pair][side], y, fmt_money(amounts[pair]), 9, False, "r")
        y += 7
    s.hline(20, 268, y - 3)
    s.text(24, y + 3, "ВСИЧКО", 9.5, True)
    for pair in _PAIRS:
        for x, side in zip(_X[pair], ("debit", "credit"), strict=True):
            s.text(x, y + 3, fmt_money(v[f"{pair}_{side}"]), 9, True, "r")
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("cash_receipt_order", "standard"): (_receipt_values, _draw_receipt),
    ("cash_payment_order", "standard"): (_payment_values, _draw_payment),
    ("trial_balance", "standard"): (_trial_values, _draw_trial),
}
