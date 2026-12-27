"""What a till prints (Наредба № Н-18): the fiscal receipt and the daily report, on a paper strip.
The device numbers are made up: two letters and six digits, as the QR code reader expects them."""

from __future__ import annotations

import random
from decimal import Decimal
from typing import Any

from .core import (
    STRIP,
    Builder,
    Sheet,
    date_text,
    fmt_money,
    make_amount,
    make_company,
    make_eik,
)
from .trade import make_date

_WIDTH, _LEFT, _RIGHT, _MIDDLE = STRIP[0], 6.0, 74.0, 40.0
_ITEMS = ("Хартия А4", "Тонер", "Кафе", "Вода", "Боя", "Крушка", "Папка")
_STREETS = ("ул. Примерна 1", "бул. Образцов 12", "ул. Тестова 7")


def _device(rng: random.Random) -> str:
    return f"{rng.choice(('ZK', 'DT', 'DY'))}{rng.randint(100_000, 999_999)}"


def _pair(s: Sheet, y: float, label: str, value: str, bold: bool = False) -> None:
    s.text(_LEFT, y, label, 9 if not bold else 10.5, bold)
    s.text(_RIGHT, y, value, 9 if not bold else 10.5, bold, "r")


def _letterhead(s: Sheet, v: dict[str, Any]) -> None:
    s.text(_MIDDLE, 10, v["issuer_name"], 10, True, "c")
    s.text(_MIDDLE, 15, v["_address"], 8, False, "c")
    s.text(_MIDDLE, 20, f"ЕИК {v['issuer_eik']}", 9, False, "c")
    s.text(_MIDDLE, 25, f"ИН по ЗДДС BG{v['issuer_eik']}", 9, False, "c")


def _receipt_values(rng: random.Random) -> dict[str, Any]:
    items = [(rng.choice(_ITEMS), make_amount(rng, 1, 90)) for _ in range(rng.randint(1, 6))]
    total = sum((a for _, a in items), Decimal("0.00"))
    values: dict[str, Any] = {
        "issuer_name": make_company(rng),
        "issuer_eik": make_eik(rng),
        "receipt_number": f"{rng.randint(1, 999_999):07d}",
        "date": make_date(rng),
        "time": f"{rng.randint(8, 20):02d}:{rng.randint(0, 59):02d}:{rng.randint(0, 59):02d}",
        "amount": total,
        "device_number": _device(rng),
        "_address": rng.choice(_STREETS),
        "_items": items,
    }
    values["cash_amount" if rng.random() < 0.5 else "card_amount"] = total
    return values


def _draw_receipt(v: dict[str, Any]) -> Sheet:
    s = Sheet(size=STRIP)
    _letterhead(s, v)
    y = 34.0
    for name, amount in v["_items"]:
        _pair(s, y, name, f"{fmt_money(amount)} Б")
        y += 5.5
    s.hline(_LEFT, _RIGHT, y - 1.5)
    _pair(s, y + 6.5, "ОБЩА СУМА", fmt_money(v["amount"]), bold=True)
    label, key = ("В БРОЙ", "cash_amount") if "cash_amount" in v else ("С КАРТА", "card_amount")
    _pair(s, y + 13.5, label, fmt_money(v[key]))
    _pair(s, y + 21, "Касов бон №", v["receipt_number"])
    _pair(s, y + 26.5, "Дата", date_text(v["date"]))
    _pair(s, y + 32, "Час", v["time"])
    s.text(_MIDDLE, y + 42, "ФИСКАЛЕН БОН", 11, True, "c")
    _pair(s, y + 49, "ФУ №", v["device_number"])
    return s


def _daily_values(rng: random.Random) -> dict[str, Any]:
    groups = {
        "turnover_a": make_amount(rng, 0, 300),
        "turnover_b": make_amount(rng, 100, 4_000),
        "turnover_v": Decimal("0.00"),
        "turnover_g": make_amount(rng, 0, 900),
    }
    total = sum(groups.values(), Decimal("0.00"))
    cash = Decimal(rng.randint(0, int(total)))
    return {
        "issuer_name": make_company(rng),
        "issuer_eik": make_eik(rng),
        "site": f"Магазин {rng.randint(1, 30)}",
        "device_number": _device(rng),
        "report_number": f"{rng.randint(1, 1800):04d}",
        "report_date": make_date(rng),
        **groups,
        "total_amount": total,
        "storno_amount": make_amount(rng, 0, 60),
        "cash_amount": cash,
        "card_amount": total - cash,
        "_address": rng.choice(_STREETS),
    }


def _draw_daily(v: dict[str, Any]) -> Sheet:
    s = Sheet(size=STRIP)
    _letterhead(s, v)
    _pair(s, 33, "Обект", v["site"])
    s.text(_MIDDLE, 42, "ДНЕВЕН ФИНАНСОВ ОТЧЕТ", 10, True, "c")
    s.text(_MIDDLE, 47.5, "С НУЛИРАНЕ", 10, True, "c")
    _pair(s, 56, "Отчет Z №", v["report_number"])
    _pair(s, 61.5, "Дата", date_text(v["report_date"]))
    y = 71.0
    for letter, key in (("А", "a"), ("Б", "b"), ("В", "v"), ("Г", "g")):
        _pair(s, y, f"ОБОРОТ ГРУПА {letter}", fmt_money(v[f"turnover_{key}"]))
        y += 5.5
    s.hline(_LEFT, _RIGHT, y - 1.5)
    _pair(s, y + 6.5, "ОБЩ ОБОРОТ", fmt_money(v["total_amount"]), bold=True)
    _pair(s, y + 14, "ПЛАЩАНЕ В БРОЙ", fmt_money(v["cash_amount"]))
    _pair(s, y + 19.5, "ПЛАЩАНЕ С КАРТА", fmt_money(v["card_amount"]))
    _pair(s, y + 27, "СТОРНО ОПЕРАЦИИ", fmt_money(v["storno_amount"]))
    _pair(s, y + 38, "ФУ №", v["device_number"])
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("fiscal_receipt", "strip"): (_receipt_values, _draw_receipt),
    ("cash_register_daily_report", "strip"): (_daily_values, _draw_daily),
}
