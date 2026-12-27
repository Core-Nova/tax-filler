"""Purchase and sales documents firms receive for bookkeeping. Made-up companies and
valid-checksum identifiers only; which side the client is on is not the scanner's question."""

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
    to_cents,
)

_GOODS = ("Счетоводни услуги", "Консумативи", "Наем на техника", "Абонамент", "Транспорт")


def _invoice_values(rng: random.Random) -> dict[str, Any]:
    year = rng.randint(2024, 2026)
    lines = [(rng.choice(_GOODS), make_amount(rng, 20, 3_000)) for _ in range(rng.randint(1, 4))]
    base = sum((a for _, a in lines), Decimal("0.00"))
    vat = to_cents(base * Decimal("0.20"))
    supplier_eik = make_eik(rng)
    return {
        "invoice_number": f"{rng.randint(1, 99_999):010d}",
        "invoice_date": date(year, rng.randint(1, 12), rng.randint(1, 28)),
        "supplier_name": make_company(rng),
        "supplier_eik": supplier_eik,
        "supplier_vat_number": "BG" + supplier_eik,
        "recipient_name": make_company(rng),
        "recipient_eik": make_eik(rng),
        "tax_base": base,
        "vat_amount": vat,
        "total_amount": base + vat,
        "_lines": lines,
    }


def _draw_invoice(v: dict[str, Any]) -> Sheet:
    """A plain invoice: number and date, supplier and recipient, the lines, base, VAT and total."""
    s = Sheet()
    s.text(105, 22, "ФАКТУРА", 18, True, "c")
    s.text(105, 29, "ОРИГИНАЛ", 9, False, "c")
    draw_labelled(s, 40, "Номер на фактурата:", v["invoice_number"])
    draw_labelled(s, 47, "Дата на издаване:", date_text(v["invoice_date"]))
    draw_labelled(s, 58, "Наименование на доставчика:", v["supplier_name"])
    draw_labelled(s, 65, "ЕИК на доставчика:", v["supplier_eik"])
    draw_labelled(s, 72, "ДДС номер на доставчика:", v["supplier_vat_number"])
    draw_labelled(s, 83, "Наименование на получателя:", v["recipient_name"])
    draw_labelled(s, 90, "ЕИК на получателя:", v["recipient_eik"])
    s.hline(15, 195, 98)
    s.text(24, 104, "Наименование на стоката или услугата", 8.5, True)
    s.text(192, 104, "Стойност", 8.5, True, "r")
    y = 112.0
    for name, amount in v["_lines"]:
        s.text(24, y, name, 9)
        s.text(192, y, fmt_money(amount), 9, False, "r")
        y += 7
    s.hline(15, 195, y)
    draw_labelled(s, y + 8, "Данъчна основа:", fmt_money(v["tax_base"]), right=True)
    draw_labelled(s, y + 15, "Сума на ДДС:", fmt_money(v["vat_amount"]), right=True)
    draw_labelled(s, y + 22, "Сума за плащане:", fmt_money(v["total_amount"]), right=True)
    s.text(24, y + 36, "Основание на сделката: продажба", 8)
    return s


def _party(rng: random.Random, prefix: str) -> dict[str, Any]:
    return {f"{prefix}_name": make_company(rng), f"{prefix}_eik": make_eik(rng)}


def _vat3(base: Decimal, rate: str = "0.20") -> dict[str, Decimal]:
    vat = to_cents(base * Decimal(rate))
    return {"tax_base": base, "vat_amount": vat, "total_amount": base + vat}


def make_date(rng: random.Random, first_year: int = 2025, last_year: int = 2026) -> date:
    return date(rng.randint(first_year, last_year), rng.randint(1, 12), rng.randint(1, 28))


def _draw_parties(s: Sheet, y: float, v: dict[str, Any]) -> float:
    """The supplier and the recipient of a purchase or sales document."""
    pairs = [
        ("Наименование на доставчика:", v["supplier_name"]),
        ("ЕИК на доставчика:", v["supplier_eik"]),
    ]
    if "supplier_vat_number" in v:
        pairs.append(("ДДС номер на доставчика:", v["supplier_vat_number"]))
    pairs += [
        ("Наименование на получателя:", v["recipient_name"]),
        ("ЕИК на получателя:", v["recipient_eik"]),
    ]
    return s.rows(y, pairs)


def _draw_vat3(s: Sheet, y: float, v: dict[str, Any]) -> float:
    return s.amounts(
        y,
        (
            ("Данъчна основа:", v["tax_base"]),
            ("Сума на ДДС:", v["vat_amount"]),
            ("Сума за плащане:", v["total_amount"]),
        ),
    )


def _mixed_invoice_values(rng: random.Random) -> dict[str, Any]:
    """An invoice with goods at the standard and at the reduced rate (a hotel with a dinner)."""
    supplier = _party(rng, "supplier")
    high, low = make_amount(rng, 50, 2_000), make_amount(rng, 50, 2_000)
    vat_high, vat_low = to_cents(high * Decimal("0.20")), to_cents(low * Decimal("0.09"))
    return {
        "invoice_number": f"{rng.randint(1, 99_999):010d}",
        "invoice_date": make_date(rng),
        **supplier,
        "supplier_vat_number": "BG" + supplier["supplier_eik"],
        **_party(rng, "recipient"),
        "tax_base_standard": high,
        "vat_amount_standard": vat_high,
        "tax_base_reduced": low,
        "vat_amount_reduced": vat_low,
        "tax_base": high + low,
        "vat_amount": vat_high + vat_low,
        "total_amount": high + low + vat_high + vat_low,
        "payment_method": rng.choice(("в брой", "банков път", "с карта")),
    }


def _draw_mixed_invoice(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 22, "ФАКТУРА", 18, True, "c")
    s.rows(
        36,
        (
            ("Номер на фактурата:", v["invoice_number"]),
            ("Дата на издаване:", date_text(v["invoice_date"])),
        ),
    )
    y = _draw_parties(s, 54, v)
    s.hline(15, 195, y)
    s.text(24, y + 7, "Настаняване", 9)
    s.text(24, y + 14, "Вечеря", 9)
    s.hline(15, 195, y + 18)
    y = s.amounts(
        y + 26,
        (
            ("Данъчна основа 9%:", v["tax_base_reduced"]),
            ("ДДС 9%:", v["vat_amount_reduced"]),
            ("Данъчна основа 20%:", v["tax_base_standard"]),
            ("ДДС 20%:", v["vat_amount_standard"]),
            ("Общо данъчна основа:", v["tax_base"]),
            ("Общо ДДС:", v["vat_amount"]),
            ("Сума за плащане:", v["total_amount"]),
        ),
    )
    draw_labelled(s, y + 5, "Начин на плащане:", v["payment_method"])
    return s


def _no_vat_invoice_values(rng: random.Random) -> dict[str, Any]:
    """An invoice of a supplier without VAT registration: a total and the reason, no VAT line."""
    return {
        "invoice_number": f"{rng.randint(1, 99_999):010d}",
        "invoice_date": make_date(rng),
        **_party(rng, "supplier"),
        **_party(rng, "recipient"),
        "total_amount": make_amount(rng, 40, 4_000),
        "no_vat_basis": "чл. 113, ал. 9 от ЗДДС",
    }


def _draw_no_vat_invoice(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 22, "ФАКТУРА", 18, True, "c")
    s.text(105, 29, "ОРИГИНАЛ", 9, False, "c")
    s.rows(
        40,
        (
            ("Номер на фактурата:", v["invoice_number"]),
            ("Дата на издаване:", date_text(v["invoice_date"])),
        ),
    )
    y = _draw_parties(s, 58, v)
    s.hline(15, 195, y)
    s.text(24, y + 7, "Услуга по договор", 9)
    s.text(192, y + 7, fmt_money(v["total_amount"]), 9, False, "r")
    s.hline(15, 195, y + 11)
    y = s.amounts(y + 20, (("Сума за плащане:", v["total_amount"]),))
    draw_labelled(s, y + 5, "Основание за неначисляване на ДДС:", v["no_vat_basis"])
    return s


_NOTE_REASONS = ("връщане на стока", "отстъпка", "намалено количество", "грешна цена")


def _note_values(rng: random.Random) -> dict[str, Any]:
    issued = make_date(rng)
    return {
        "doc_number": f"{rng.randint(1, 99_999):010d}",
        "doc_date": issued,
        "original_invoice_number": f"{rng.randint(100_000, 999_999):010d}",
        "original_invoice_date": issued - timedelta(days=rng.randint(1, 90)),
        **_party(rng, "supplier"),
        **_party(rng, "recipient"),
        "reason": rng.choice(_NOTE_REASONS),
        **_vat3(make_amount(rng, 20, 3_000)),
    }


def _draw_note(title: str, v: dict[str, Any]) -> Sheet:
    s = Sheet()
    original = date_text(v["original_invoice_date"])
    s.text(105, 22, title, 17, True, "c")
    s.text(105, 30, f"към фактура № {v['original_invoice_number']} / {original}", 10, False, "c")
    s.rows(
        42,
        (
            ("Номер на известието:", v["doc_number"]),
            ("Дата на издаване:", date_text(v["doc_date"])),
        ),
    )
    y = _draw_parties(s, 60, v)
    s.hline(15, 195, y)
    s.text(24, y + 7, "Стока по фактурата", 9)
    s.text(192, y + 7, fmt_money(v["tax_base"]), 9, False, "r")
    s.hline(15, 195, y + 11)
    draw_labelled(s, y + 19, "Основание за издаване:", v["reason"])
    _draw_vat3(s, y + 28, v)
    return s


def _draw_credit_note(v: dict[str, Any]) -> Sheet:
    return _draw_note("КРЕДИТНО ИЗВЕСТИЕ", v)


def _draw_debit_note(v: dict[str, Any]) -> Sheet:
    return _draw_note("ДЕБИТНО ИЗВЕСТИЕ", v)


def _utility_values(rng: random.Random) -> dict[str, Any]:
    start = make_date(rng).replace(day=1)
    end = (start + timedelta(days=32)).replace(day=1) - timedelta(days=1)
    return {
        "invoice_number": f"{rng.randint(1_000_000, 9_999_999):010d}",
        "invoice_date": end + timedelta(days=rng.randint(1, 9)),
        "customer_number": f"{rng.randint(100_000_000, 999_999_999)}0",
        "period_from": start,
        "period_to": end,
        **_party(rng, "supplier"),
        "recipient_name": make_company(rng),
        **_vat3(make_amount(rng, 15, 900)),
    }


def _draw_utility(v: dict[str, Any]) -> Sheet:
    """A bill for electricity or water: an invoice with a customer number and a period."""
    s = Sheet()
    s.text(24, 18, v["supplier_name"], 12, True)
    s.text(24, 25, f"ЕИК на доставчика: {v['supplier_eik']}", 9)
    s.text(192, 18, "ФАКТУРА", 13, True, "r")
    y = s.rows(
        40,
        (
            ("Номер на фактурата:", v["invoice_number"]),
            ("Дата на издаване:", date_text(v["invoice_date"])),
            ("Клиентски номер:", v["customer_number"]),
            ("Отчетен период от:", date_text(v["period_from"])),
            ("Отчетен период до:", date_text(v["period_to"])),
            ("Име на клиента:", v["recipient_name"]),
        ),
    )
    s.hline(15, 195, y)
    s.text(24, y + 7, "Старо показание", 8.5, True)
    s.text(80, y + 7, "Ново показание", 8.5, True)
    s.text(136, y + 7, "Консумация", 8.5, True)
    s.text(24, y + 14, "10452", 9)
    s.text(80, y + 14, "10811", 9)
    s.text(136, y + 14, "359", 9)
    s.hline(15, 195, y + 18)
    _draw_vat3(s, y + 28, v)
    return s


def _protocol_values(rng: random.Random) -> dict[str, Any]:
    vat3 = _vat3(make_amount(rng, 20, 5_000))
    return {
        "doc_number": f"{rng.randint(1, 99_999):010d}",
        "doc_date": make_date(rng),
        **_party(rng, "issuer"),
        "supplier_name": rng.choice(("Sample Software GmbH", "Example Cloud Ltd", "Demo Tools BV")),
        "supplier_vat_id": f"DE{rng.randint(100_000_000, 999_999_999)}",
        "invoice_ref": f"INV-{rng.randint(1_000, 9_999)}",
        "basis": rng.choice(("чл. 82, ал. 2 от ЗДДС", "чл. 84 от ЗДДС")),
        "tax_base": vat3["tax_base"],
        "vat_amount": vat3["vat_amount"],
    }


def _draw_protocol(v: dict[str, Any]) -> Sheet:
    """The protocol with which the recipient charges the VAT itself (reverse charge)."""
    s = Sheet()
    s.text(105, 22, "ПРОТОКОЛ", 18, True, "c")
    s.text(105, 30, "по чл. 117, ал. 1 от ЗДДС", 11, False, "c")
    y = s.rows(
        42,
        (
            ("Номер на протокола:", v["doc_number"]),
            ("Дата на издаване:", date_text(v["doc_date"])),
            ("Издател на протокола:", v["issuer_name"]),
            ("ЕИК на издателя:", v["issuer_eik"]),
            ("Наименование на доставчика:", v["supplier_name"]),
            ("ДДС номер на доставчика:", v["supplier_vat_id"]),
            ("Във връзка с фактура:", v["invoice_ref"]),
            ("Основание за начисляване:", v["basis"]),
        ),
    )
    s.hline(15, 195, y)
    s.amounts(y + 8, (("Данъчна основа:", v["tax_base"]), ("Начислен ДДС:", v["vat_amount"])))
    s.text(24, y + 34, "Съставил:", 8)
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("invoice", "standard"): (_invoice_values, _draw_invoice),
    ("invoice", "mixed_rates"): (_mixed_invoice_values, _draw_mixed_invoice),
    ("invoice", "no_vat"): (_no_vat_invoice_values, _draw_no_vat_invoice),
    ("credit_note", "standard"): (_note_values, _draw_credit_note),
    ("debit_note", "standard"): (_note_values, _draw_debit_note),
    ("vat_protocol", "standard"): (_protocol_values, _draw_protocol),
    ("utility_bill", "standard"): (_utility_values, _draw_utility),
}
