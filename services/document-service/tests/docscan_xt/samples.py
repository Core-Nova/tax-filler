"""Synthetic XT wage statements (fictional country, no real person or company): a born-digital
PDF drawn with reportlab's built-in Helvetica (Latin only, no font file needed) and the fields the
scanner must read from it, as JSON beside it. Seeded, so the same seed gives the same bytes."""

from __future__ import annotations

import io
import json
import random
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any

from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

from .adapter import xtin_check_digit

PAGE_W_MM, PAGE_H_MM = 210.0, 297.0
_EMPLOYERS = ("Example Works Ltd", "Sample Trading Co", "Placeholder Industries")


def make_xtin(rng: random.Random) -> str:
    body = f"{rng.randint(10_000, 99_999)}"
    return body + str(xtin_check_digit(body))


def wage_values(rng: random.Random) -> dict[str, Any]:
    wages = Decimal(rng.randint(1_000_000, 9_000_000)) / 100
    withheld = (wages * Decimal("0.10")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {
        "employer_name": rng.choice(_EMPLOYERS),
        "employee_number": make_xtin(rng),
        "period_end": "2026-12-31",
        "gross_wages": f"{wages:.2f}",
        "tax_withheld": f"{withheld:.2f}",
    }


def _line(c: canvas.Canvas, y_mm: float, label: str, value: str) -> None:
    c.setFont("Helvetica", 10.5)
    c.drawString(20 * mm, (PAGE_H_MM - y_mm) * mm, f"{label}:")
    c.drawString(90 * mm, (PAGE_H_MM - y_mm) * mm, value)


def render_wage_statement(values: dict[str, Any]) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(PAGE_W_MM * mm, PAGE_H_MM * mm), invariant=1)
    c.setFont("Helvetica-Bold", 16)
    c.drawCentredString(105 * mm, (PAGE_H_MM - 22) * mm, "XT WAGE STATEMENT")
    c.setFont("Helvetica", 9)
    c.drawCentredString(105 * mm, (PAGE_H_MM - 29) * mm, "Fictional test country - tax year 2026")
    _line(c, 45, "Employer name", values["employer_name"])
    _line(c, 53, "Employee number", values["employee_number"])
    _line(c, 61, "Period ending", values["period_end"])
    _line(c, 80, "Gross wages", f"{Decimal(values['gross_wages']):,.2f}")
    _line(c, 88, "Tax withheld", f"{Decimal(values['tax_withheld']):,.2f}")
    c.showPage()
    c.save()
    return buf.getvalue()


def generate_set(out: Path, count: int, seed: int) -> list[dict[str, Any]]:
    """``count`` statements as ``xt_wage_statement.standard.<nn>.pdf`` with their ``.json``."""
    out.mkdir(parents=True, exist_ok=True)
    made = []
    for i in range(count):
        values = wage_values(random.Random(f"{seed}:{i}"))
        stem = f"xt_wage_statement.standard.{i:02d}"
        (out / f"{stem}.pdf").write_bytes(render_wage_statement(values))
        expected = {"doc_type": "xt_wage_statement", "layout": "standard", "fields": values}
        (out / f"{stem}.json").write_text(json.dumps(expected, indent=2) + "\n", encoding="utf-8")
        made.append(expected)
    return made
