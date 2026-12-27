"""Goods that cross a border: the import declaration and the CMR consignment note."""

from __future__ import annotations

import random
from datetime import timedelta
from decimal import Decimal
from typing import Any

from .core import (
    Builder,
    Sheet,
    date_text,
    make_amount,
    make_company,
    make_eik,
    tick_box,
    to_cents,
)
from .trade import make_date

_ABROAD = ("Sample Parts GmbH", "Example Trade SRL", "Demo Machines SpA")


def _import_values(rng: random.Random) -> dict[str, Any]:
    accepted = make_date(rng)
    value = make_amount(rng, 200, 40_000)
    duty = to_cents(value * Decimal(rng.randint(0, 12)) / 100)
    base = value + duty + make_amount(rng, 0, 300)
    code = "".join(rng.choice("ABCDEFGHKLMNPRSTUVWXYZ0123456789") for _ in range(8))
    return {
        "mrn": f"{accepted.year % 100}BG{rng.randint(1_000, 9_999):06d}{code}",
        "accepted_on": accepted,
        "importer_name": make_company(rng),
        "importer_eik": make_eik(rng),
        "customs_value": value,
        "duty": duty,
        "tax_base": base,
        "vat_amount": to_cents(base * Decimal("0.20")),
    }


def _draw_import(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 18, "МИТНИЧЕСКА ДЕКЛАРАЦИЯ", 14, True, "c")
    s.text(105, 25, "за допускане за свободно обращение (внос)", 10, False, "c")
    y = s.rows(
        40,
        (
            ("MRN:", v["mrn"]),
            ("Дата на приемане:", date_text(v["accepted_on"])),
            ("Вносител:", v["importer_name"]),
            ("ЕИК на вносителя:", v["importer_eik"]),
        ),
    )
    s.hline(15, 195, y)
    s.amounts(
        y + 8,
        (
            ("Митническа стойност:", v["customs_value"]),
            ("Мито:", v["duty"]),
            ("Данъчна основа за ДДС:", v["tax_base"]),
            ("ДДС при внос:", v["vat_amount"]),
        ),
    )
    return s


def _cmr_values(rng: random.Random) -> dict[str, Any]:
    loaded = make_date(rng)
    return {
        "cmr_number": str(rng.randint(100_000, 9_999_999)),
        "sender_name": make_company(rng),
        "consignee_name": rng.choice(_ABROAD),
        "delivered_at": rng.choice(("Berlin, Germany", "Milano, Italy", "Bucuresti, Romania")),
        "loaded_at": rng.choice(("Пловдив, България", "Русе, България")),
        "loaded_on": loaded,
        "goods": rng.choice(("Машинни части", "Мебели", "Текстил")),
        "weight": str(rng.randint(100, 24_000)),
        "vehicle": f"РР{rng.randint(1_000, 9_999)}ТТ",
        "signed_box_24": rng.random() < 0.7,
        "delivered_on": loaded + timedelta(days=rng.randint(1, 9)),
    }


def _draw_cmr(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(24, 16, "CMR", 20, True)
    s.text(192, 14, "МЕЖДУНАРОДНА ТОВАРИТЕЛНИЦА", 11, True, "r")
    s.text(192, 20, "INTERNATIONAL CONSIGNMENT NOTE", 9, False, "r")
    s.rows(
        34,
        (
            ("Номер на товарителницата:", v["cmr_number"]),
            ("1 Изпращач (Sender):", v["sender_name"]),
            ("2 Получател (Consignee):", v["consignee_name"]),
            ("3 Място на доставка:", v["delivered_at"]),
            ("4 Място на натоварване:", v["loaded_at"]),
            ("Дата на натоварване:", date_text(v["loaded_on"])),
            ("9 Вид на стоката:", v["goods"]),
            ("11 Бруто тегло в кг:", v["weight"]),
            ("18 Рег. № на превозното средство:", v["vehicle"]),
        ),
        11.0,
    )
    s.hline(15, 195, 135)
    s.text(24, 145, f"{tick_box(v['signed_box_24'])} 24 Стоката е получена (подпис)", 9.5)
    s.rows(155, (("Дата на получаване:", date_text(v["delivered_on"])),))
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("customs_import_declaration", "standard"): (_import_values, _draw_import),
    ("cmr", "standard"): (_cmr_values, _draw_cmr),
}
