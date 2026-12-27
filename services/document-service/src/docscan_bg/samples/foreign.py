"""Documents from abroad, in English or German: a supplier's invoice, a broker's reports, a wage
certificate. Company names say they are samples; VAT numbers use made-up digits."""

from __future__ import annotations

import random
from datetime import date
from decimal import Decimal
from typing import Any

from .core import (
    A4_LANDSCAPE,
    Builder,
    Sheet,
    draw_labelled,
    fmt_money,
    make_amount,
    make_eik,
    to_cents,
)
from .trade import make_date

_SUPPLIERS = ("Sample Software GmbH", "Example Cloud Ltd", "Demo Tools BV", "Placeholder Media Inc")
_VAT_FORMS = (("DE", 9), ("IE", 7), ("NL", 9), ("FR", 11))
_MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September",
           "October", "November", "December")  # fmt: skip


def english_date(d: date) -> str:
    return f"{d.day} {_MONTHS[d.month - 1]} {d.year}"


def _foreign_vat_id(rng: random.Random) -> str:
    country, digits = rng.choice(_VAT_FORMS)
    return country + "".join(str(rng.randint(0, 9)) for _ in range(digits))


def _invoice_values(rng: random.Random) -> dict[str, Any]:
    net = make_amount(rng, 10, 5_000)
    return {
        "invoice_number": f"INV-{rng.randint(2025, 2026)}-{rng.randint(1, 9_999):04d}",
        "invoice_date": make_date(rng),
        "supplier_name": rng.choice(_SUPPLIERS),
        "supplier_vat_id": _foreign_vat_id(rng),
        "recipient_vat_id": "BG" + make_eik(rng),
        "net_amount": net,
        "vat_amount": Decimal("0.00"),
        "total_amount": net,
        "currency": rng.choice(("EUR", "EUR", "USD", "GBP")),
        "reverse_charge_note": "Article 196 Directive 2006/112/EC",
    }


def _draw_invoice(v: dict[str, Any]) -> Sheet:
    """The reverse-charge invoice of an EU supplier, dates in words, amounts to the right."""
    s = Sheet()
    s.text(24, 20, v["supplier_name"], 13, True)
    s.text(24, 27, f"VAT ID: {v['supplier_vat_id']}", 9)
    s.text(192, 20, "INVOICE", 17, True, "r")
    s.rows(
        44,
        (
            ("Invoice number:", v["invoice_number"]),
            ("Invoice date:", english_date(v["invoice_date"])),
            ("Bill to:", "Образцова Търговия ЕООД"),
            ("Customer VAT ID:", v["recipient_vat_id"]),
            ("Currency:", v["currency"]),
        ),
    )
    s.hline(15, 195, 80)
    s.text(24, 86, "Description", 8.5, True)
    s.text(192, 86, "Amount", 8.5, True, "r")
    s.text(24, 94, "Software subscription", 9)
    s.text(192, 94, fmt_money(v["net_amount"]), 9, False, "r")
    s.hline(15, 195, 99)
    y = s.amounts(
        108,
        (
            ("Subtotal:", v["net_amount"]),
            ("Total VAT:", v["vat_amount"]),
            ("Total due:", v["total_amount"]),
        ),
    )
    draw_labelled(s, y + 8, "Reverse charge:", v["reverse_charge_note"])
    return s


DIVIDEND_ROWS = 12
_HOLDINGS = (
    ("SAMPLE CORP", "US"),
    ("DEMO PLC", "IE"),
    ("DEMO AG", "DE"),
    ("SAMPLE SA", "FR"),
)
_DIVIDEND_COLUMNS = (
    ("pay_date", "Pay date", 14, "l"),
    ("instrument", "Instrument", 44, "l"),
    ("isin", "ISIN", 96, "l"),
    ("country", "Country", 138, "l"),
    ("gross", "Gross amount", 192, "r"),
    ("withheld", "Withholding tax", 230, "r"),
    ("net", "Net amount", 266, "r"),
    ("currency", "Curr", 274, "l"),
)


def _dividend_values(rng: random.Random) -> dict[str, Any]:
    year, currency = rng.randint(2025, 2026), rng.choice(("USD", "EUR"))
    values: dict[str, Any] = {"period_from": date(year, 1, 1), "period_to": date(year, 12, 31)}
    sums = dict.fromkeys(("gross", "withheld", "net"), Decimal("0.00"))
    for n in range(1, rng.randint(3, DIVIDEND_ROWS) + 1):
        name, country = rng.choice(_HOLDINGS)
        gross = make_amount(rng, 1, 400)
        withheld = to_cents(gross * Decimal(rng.choice(("0.15", "0.10", "0.25"))))
        row = {"gross": gross, "withheld": withheld, "net": gross - withheld}
        values |= {
            f"row_{n}_pay_date": date(year, rng.randint(1, 12), rng.randint(1, 28)),
            f"row_{n}_instrument": name,
            f"row_{n}_isin": f"{country}{rng.randint(1, 999_999_999):010d}",
            f"row_{n}_country": country,
            f"row_{n}_currency": currency,
            **{f"row_{n}_{k}": x for k, x in row.items()},
        }
        sums = {k: x + row[k] for k, x in sums.items()}
    return values | {f"{k}_total": x for k, x in sums.items()}


def _draw_dividends(v: dict[str, Any]) -> Sheet:
    s = Sheet(size=A4_LANDSCAPE)
    s.text(14, 14, "Sample Brokerage Ltd", 11, True)
    s.text(148, 22, "DIVIDENDS REPORT", 15, True, "c")
    s.text(14, 32, f"Period from: {v['period_from'].isoformat()}", 9.5)
    s.text(80, 32, f"Period to: {v['period_to'].isoformat()}", 9.5)
    y = 44.0
    for _, caption, x, align in _DIVIDEND_COLUMNS:
        s.text(x, y, caption, 8.5, True, align)
    s.hline(12, 285, y + 2.5)
    for n in range(1, DIVIDEND_ROWS + 1):
        if f"row_{n}_isin" not in v:
            break
        y += 7.5
        for key, _, x, align in _DIVIDEND_COLUMNS:
            s.text(x, y, _shown(v[f"row_{n}_{key}"]), 9, False, align)
    s.hline(12, 285, y + 3)
    for label, key in (("Total gross", "gross_total"), ("Total withheld", "withheld_total"),
                       ("Total net", "net_total")):  # fmt: skip
        y += 9
        s.text(14, y, label, 9.5, True)
        s.text(192, y, fmt_money(v[key]), 9.5, True, "r")
    return s


def _shown(value: Any) -> str:
    if isinstance(value, Decimal):
        return fmt_money(value)
    return value.isoformat() if isinstance(value, date) else str(value)


def _statement_values(rng: random.Random) -> dict[str, Any]:
    year = rng.randint(2025, 2026)
    proceeds, cost = make_amount(rng, 1_000, 90_000), make_amount(rng, 1_000, 60_000)
    return {
        "account_number": f"U{rng.randint(1_000_000, 9_999_999)}",
        "period_from": date(year, 1, 1),
        "period_to": date(year, 12, 31),
        "currency": rng.choice(("USD", "EUR")),
        "total_proceeds": proceeds + cost,
        "total_cost": cost,
        "total_gain": proceeds,
        "total_fees": make_amount(rng, 1, 200),
    }


def _draw_statement(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(24, 16, "Sample Brokerage Ltd", 11, True)
    s.text(105, 30, "ANNUAL STATEMENT", 16, True, "c")
    s.text(105, 37, "Realised gains and losses", 10, False, "c")
    y = s.rows(
        52,
        (
            ("Account number:", v["account_number"]),
            ("Period from:", v["period_from"].isoformat()),
            ("Period to:", v["period_to"].isoformat()),
            ("Base currency:", v["currency"]),
        ),
    )
    s.hline(15, 195, y)
    s.amounts(
        y + 8,
        (
            ("Total proceeds:", v["total_proceeds"]),
            ("Total cost basis:", v["total_cost"]),
            ("Total realised gain:", v["total_gain"]),
            ("Total fees:", v["total_fees"]),
        ),
    )
    return s


def _wage_values(rng: random.Random) -> dict[str, Any]:
    gross = make_amount(rng, 8_000, 90_000)
    return {
        "tax_year": str(rng.randint(2024, 2026)),
        "employer_name": rng.choice(("Muster Technik GmbH", "Beispiel Logistik AG")),
        "person_name": rng.choice(("Ivan Testov", "Maria Primerova", "Petar Obraztsov")),
        "gross_amount": gross,
        "tax_paid": to_cents(gross * Decimal(rng.randint(5, 35)) / 100),
        "social_contributions": to_cents(gross * Decimal("0.093")),
        "currency": "EUR",
    }


def _draw_wage(v: dict[str, Any]) -> Sheet:
    """The German certificate: a numbered list, amounts to the right, euro format."""
    s = Sheet()
    s.text(105, 18, "Ausdruck der elektronischen", 13, True, "c")
    s.text(105, 25, "Lohnsteuerbescheinigung", 15, True, "c")
    y = s.rows(
        42,
        (
            ("Kalenderjahr:", v["tax_year"]),
            ("Arbeitnehmer:", v["person_name"]),
            ("Name des Arbeitgebers:", v["employer_name"]),
            ("Alle Betraege in:", v["currency"]),
        ),
    )
    s.hline(15, 195, y)
    s.amounts(
        y + 8,
        (
            ("3. Bruttoarbeitslohn", v["gross_amount"]),
            ("4. Einbehaltene Lohnsteuer", v["tax_paid"]),
            ("23. Arbeitnehmeranteil Rentenversicherung", v["social_contributions"]),
        ),
        9.0,
    )
    return s


BUILDERS: dict[tuple[str, str], Builder] = {
    ("foreign_invoice", "english"): (_invoice_values, _draw_invoice),
    ("broker_dividend_report", "english"): (_dividend_values, _draw_dividends),
    ("broker_statement", "annual_summary"): (_statement_values, _draw_statement),
    ("foreign_wage_certificate", "german"): (_wage_values, _draw_wage),
}
