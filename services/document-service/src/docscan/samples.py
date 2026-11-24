"""Synthetic test documents: obviously fake people and companies, valid-checksum identifiers.

    python -m docscan.samples --out <dir> [--count N] [--seed S]

Every document is drawn once as a born-digital PDF (reportlab, real text layer) and rendered to
an image with pypdfium2; the image is then degraded (rotation, blur, shadow, JPEG noise,
perspective). Each document comes with its expected fields as JSON, plus a ``manifest.json``.
Mirrors the idea of libs/validation Synthetic: seeded, never real identifiers.
"""

from __future__ import annotations

import argparse
import io
import json
import os
import random
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import pypdfium2 as pdfium
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from . import identifiers as ids

RENDER_DPI = 150
PAGE_W_MM, PAGE_H_MM = 210.0, 297.0
FONT_CANDIDATES = (
    ("C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/arialbd.ttf"),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
     "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
     "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"),
)  # fmt: skip
CENT = Decimal("0.01")

LAYOUTS: tuple[tuple[str, str], ...] = (
    ("sb_45_1", "label_value"),
    ("sb_45_1", "stacked_table"),
    ("sb_45_4", "standard"),
    ("smetka_izplateni_sumi", "standard"),
)
VARIANTS = ("clean", "rot_p5", "rot_m5_photo", "blur", "shadow", "noisy_jpeg", "perspective")


# --------------------------------------------------------------------------- identifiers


def make_egn(rng: random.Random, born: date | None = None, female: bool | None = None) -> str:
    born = born or date(rng.randint(1955, 2002), rng.randint(1, 12), rng.randint(1, 28))
    female = rng.random() < 0.5 if female is None else female
    month = born.month + (40 if born.year >= 2000 else 0)
    nine = f"{born.year % 100:02d}{month:02d}{born.day:02d}{rng.randint(0, 99):02d}"
    nine += str(rng.randint(0, 4) * 2 + (1 if female else 0))  # digit 9 parity encodes sex
    return nine + str(ids.egn_check_digit(nine))


def make_eik(rng: random.Random) -> str:
    while True:
        eight = f"{rng.randint(10_000_000, 99_999_999)}"
        for d in range(10):
            if ids.is_valid_eik(eight + str(d)):
                return eight + str(d)


def make_iban(rng: random.Random) -> str:
    """Bulgarian IBAN with the reserved ``TEST`` bank code and valid mod-97 check digits."""
    bban = f"TEST{rng.randint(1000, 9999)}10{rng.randint(10_000_000, 99_999_999)}"
    digits = "".join(c if c.isdigit() else str(ord(c) - 55) for c in bban + "BG00")
    check = 98 - int(digits) % 97
    iban = f"BG{check:02d}{bban}"
    assert ids.is_bulgarian_iban(iban)
    return iban


# --------------------------------------------------------------------------- fake data

_MALE = ("Иван", "Петър", "Георги", "Николай", "Димитър", "Стефан", "Борис")
_FEMALE = ("Мария", "Елена", "Анна", "Виктория", "Десислава", "Йорданка", "Радка")
_SECOND = ("Тестов", "Примеров", "Образцов", "Пробен")
_THIRD = ("Фиктивен", "Условен", "Измислен", "Макетен")
_COMPANY = ("Фиктивна Компания", "Примерен Софтуер", "Образцова Търговия", "Тестов Консулт",
            "Пробна Логистика", "Условна Индустрия")  # fmt: skip
_FORM = ("ЕООД", "ООД", "АД")


def make_person(rng: random.Random) -> tuple[str, bool]:
    female = rng.random() < 0.5
    first = rng.choice(_FEMALE if female else _MALE)
    second, third = rng.choice(_SECOND), rng.choice(_THIRD)
    if female:
        second, third = second + "а", third[:-2] + "на"
    return f"{first} {second} {third}", female


def make_company(rng: random.Random) -> str:
    return f"{rng.choice(_COMPANY)} {rng.choice(_FORM)}"


def _q(d: Decimal) -> Decimal:
    return d.quantize(CENT, rounding=ROUND_HALF_UP)


def fmt_money(d: Decimal) -> str:
    return f"{d:,.2f}".replace(",", " ").replace(".", ",")


def _amount(rng: random.Random, lo: int, hi: int) -> Decimal:
    return Decimal(rng.randint(lo * 100, hi * 100)) / 100


# --------------------------------------------------------------------------- page drawing


@dataclass
class Sheet:
    """A page as drawing primitives in millimetres from the top-left corner."""

    items: list[tuple] = field(default_factory=list)

    def text(self, x: float, y: float, s: str, size: float = 10.5, bold: bool = False,
             align: str = "l") -> None:  # fmt: skip
        self.items.append(("t", x, y, s, size, bold, align))

    def hline(self, x1: float, x2: float, y: float) -> None:
        self.items.append(("l", x1, y, x2))


def find_fonts() -> tuple[str, str]:
    env_r, env_b = os.environ.get("DOCSCAN_FONT"), os.environ.get("DOCSCAN_FONT_BOLD")
    if env_r:
        return env_r, env_b or env_r
    for regular, bold in FONT_CANDIDATES:
        if Path(regular).exists():
            return regular, bold if Path(bold).exists() else regular
    raise RuntimeError("no Cyrillic-capable TTF font found; set DOCSCAN_FONT")


def render_pdf(sheet: Sheet) -> bytes:
    regular, bold = find_fonts()
    if "DocscanSans" not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont("DocscanSans", regular))
        pdfmetrics.registerFont(TTFont("DocscanSans-Bold", bold))
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(PAGE_W_MM * mm, PAGE_H_MM * mm), invariant=1)
    for it in sheet.items:
        if it[0] == "t":
            _, x, y, s, size, is_bold, align = it
            c.setFont("DocscanSans-Bold" if is_bold else "DocscanSans", size)
            py = (PAGE_H_MM - y) * mm
            if align == "c":
                c.drawCentredString(x * mm, py, s)
            elif align == "r":
                c.drawRightString(x * mm, py, s)
            else:
                c.drawString(x * mm, py, s)
        else:
            _, x1, y, x2 = it
            c.setLineWidth(0.5)
            c.line(x1 * mm, (PAGE_H_MM - y) * mm, x2 * mm, (PAGE_H_MM - y) * mm)
    c.showPage()
    c.save()
    return buf.getvalue()


def render_image(pdf_bytes: bytes, dpi: int = RENDER_DPI) -> np.ndarray:
    pdf = pdfium.PdfDocument(pdf_bytes)
    try:
        pil = pdf[0].render(scale=dpi / 72).to_pil().convert("L")
    finally:
        pdf.close()
    return np.asarray(pil)


# --------------------------------------------------------------------------- documents


@dataclass
class SampleDoc:
    doc_type: str
    layout: str
    expected: dict[str, Any]
    pdf: bytes


def _yes_no(marked: bool) -> str:
    return ("[X] Да   [ ] Не") if marked else ("[ ] Да   [X] Не")


def _box(marked: bool) -> str:
    return "[X]" if marked else "[ ]"


def make_lnch(rng: random.Random) -> str:
    """A ten-digit foreigner's number (ЛНЧ) with a valid check digit."""
    nine = f"{rng.randint(100_000_000, 999_999_999)}"
    for d in range(10):
        if ids.is_valid_lnch(nine + str(d)):
            return nine + str(d)
    raise AssertionError("an ЛНЧ check digit always exists")


# Wording of the official certificate (образец № 1 по чл. 45, ал. 1 ЗДДФЛ, order ЗМФ-1099,
# ДВ 109/2025). Templates anchor on these texts, so they are kept in one place. Rows are the
# certificate's row numbers.
SB451_EMPLOYER_BOX = (
    "ДАННИ ЗА РАБОТОДАТЕЛЯ (посочват се данните на работодателя, който издава служебната бележка)"
)
SB451_EIK = "ЕИК/Служебен № от регистъра на НАП"
SB451_NAME = "НАИМЕНОВАНИЕ/ИМЕ"
SB451_MAIN = "Работодател по основно трудово правоотношение към 31 декември на данъчната година"
SB451_PERSON = "Собствено име, презиме и фамилно име"
SB451_PID = "ЕГН/ЛН/ЛНЧ/Сл. № от регистъра на НАП"
SB451_PAYER = "Данни за работодателя – изплатил дохода"
SB451_CONTRIB = "Задължителни осигурителни вноски за сметка на физическото лице"
SB451_COLUMNS = (
    ("5", "Облагаем доход", "taxable_income"),
    ("6", "Удържани по реда на КСО и ЗЗО", "contributions_withheld"),
    ("9", "Авансов данък по чл. 42 от ЗДДФЛ", "advance_tax"),
)
SB451_ROWS = (
    ("2", "Годишна данъчна основа за доходите с код 101", "_row2"),
    ("6", "Годишна данъчна основа по чл. 49, ал. 1 от ЗДДФЛ (ред 2 + ред 5)", "annual_tax_base"),
    ("13", "Данъчно облекчение за деца по чл. 22в от ЗДДФЛ", "_row13"),
    ("15", "Годишна данъчна основа по чл. 49, ал. 1 от ЗДДФЛ след намаленията", "_row15"),
    ("16", "Дължим годишен данък, определен по реда на чл. 49 от ЗДДФЛ", "_row16"),
    ("17", "Разлика между ред 16 и сбора от сумите в колона 9", "_row17"),
    ("18", "Сума по ред 17, удържана от лицето до 31 януари", "_row18"),
    ("19", "Сума по ред 17, възстановена на лицето до 31 януари", "_row19"),
    ("20", "Общ размер на удържания данък за доходите от трудови правоотношения", "tax_total"),
)


def _reconciliation(base: Decimal, advance: Decimal, children: Decimal) -> dict[str, Any]:
    """Rows 2 and 13 to 20 of a main employer's certificate; row 17 is cut to whole units."""
    after = base - children
    due = _q(after * Decimal("0.10"))
    diff = due - advance
    whole = Decimal(int(abs(diff)))
    withheld, refunded = (whole, Decimal(0)) if diff > 0 else (Decimal(0), whole)
    return {
        "annual_tax_base": base,
        "tax_total": advance + withheld - refunded,
        "_row2": base,
        "_row13": children,
        "_row15": after,
        "_row16": due,
        "_row17": whole if diff > 0 else -whole,
        "_row18": withheld,
        "_row19": refunded,
    }


def _sb_45_1_values(rng: random.Random) -> dict[str, Any]:
    name, female = make_person(rng)
    income = _amount(rng, 12_000, 78_000)
    contrib = _q(income * Decimal("0.1378"))
    base = income - contrib
    main = rng.random() < 0.7
    foreigner = rng.random() < 0.2
    advance = _q(base * Decimal("0.10")) - Decimal(rng.randint(0, 40))
    values: dict[str, Any] = {
        "employer_name": make_company(rng),
        "employer_eik": make_eik(rng),
        "main_employer": main,
        "employee_name": name,
        "employee_egn": make_lnch(rng) if foreigner else make_egn(rng, female=female),
        "tax_year": str(rng.randint(2022, 2025)),
        "taxable_income": income,
        "contributions_withheld": contrib,
        "advance_tax": advance,
    }
    if main:
        values.update(_reconciliation(base, advance, Decimal(rng.choice((0, 0, 6000)))))
    else:
        # rows 2, 5, 6, 10, 12 and 15 to 19 stay empty (instruction 4 of the form)
        values["tax_total"] = advance
    return values


def _expected(values: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in values.items():
        if k.startswith("_"):
            continue  # printed on the page, not extracted
        out[k] = f"{v:.2f}" if isinstance(v, Decimal) else v
    return out


def _amount_text(v: dict[str, Any], key: str) -> str:
    return fmt_money(v[key]) if key in v else ""


def _sb_45_1_title(s: Sheet, y: float, year: str) -> None:
    s.text(105, y, "СЛУЖЕБНА БЕЛЕЖКА", 15, True, "c")
    title = f"за облагаеми доходи от трудови правоотношения, изплатени през {year} г."
    s.text(105, y + 7, title, 10, False, "c")
    s.text(105, y + 13, "(по чл. 45, ал. 1 от ЗДДФЛ)", 10, False, "c")


def _draw_sb_45_1_label_value(v: dict[str, Any]) -> Sheet:
    """Labels left, values right; the income table printed one column per line. Starts 26 mm
    from the top: page detection on shaded photos needs a clear top margin."""
    s = Sheet()
    s.text(20, 26, "ДАННИ ЗА РАБОТОДАТЕЛЯ", 10, True)
    s.text(20, 33, SB451_EIK + ":", 9.5)
    s.text(125, 33, v["employer_eik"])
    s.text(20, 40, SB451_NAME + ":", 9.5)
    s.text(125, 40, v["employer_name"])
    s.text(20, 48, f"{_box(v['main_employer'])} {SB451_MAIN}", 9.5)
    _sb_45_1_title(s, 62, v["tax_year"])
    s.text(20, 88, "Настоящата служебна бележка се издава на:", 9.5)
    s.text(20, 96, SB451_PERSON + ":", 9.5)
    s.text(125, 96, v["employee_name"])
    s.text(20, 104, SB451_PID + ":", 9.5)
    s.text(125, 104, v["employee_egn"])
    year = v["tax_year"]
    s.text(20, 114, f"в уверение на това, че през {year} година е придобил/а облагаеми доходи", 9.5)
    s.text(20, 120, "от трудови правоотношения, както следва:", 9.5)
    s.text(20, 130, "Ред 1.1, код 101", 10, True)
    y = 138.0
    for _, label, key in SB451_COLUMNS:
        s.text(20, y, label + ":", 9.5)
        s.text(150, y, _amount_text(v, key))
        y += 7
    y += 5
    for row, label, key in SB451_ROWS:
        s.text(20, y, f"{row}. {label}", 9)
        s.text(160, y, _amount_text(v, key), 9.5)
        y += 7
    s.text(20, y + 8, f"Дата на предоставяне: 15.01.{int(v['tax_year']) + 1} г.", 9)
    s.text(120, y + 8, "Подпис на представляващия", 9)
    return s


def _draw_sb_45_1_stacked_table(v: dict[str, Any]) -> Sheet:
    """Captions above values in the header; the amounts as a two-column table."""
    s = Sheet()
    s.text(20, 24, SB451_EMPLOYER_BOX, 8.5, True)
    s.text(20, 32, SB451_EIK, 8.5)
    s.text(20, 38, v["employer_eik"], 11)
    s.text(20, 46, SB451_NAME, 8.5)
    s.text(20, 52, v["employer_name"], 11)
    s.text(20, 60, f"{_box(v['main_employer'])} {SB451_MAIN}", 9)
    _sb_45_1_title(s, 72, v["tax_year"])
    s.text(20, 96, SB451_PERSON, 8.5)
    s.text(20, 102, v["employee_name"], 11)
    s.text(20, 110, SB451_PID, 8.5)
    s.text(20, 116, v["employee_egn"], 11)
    s.text(20, 128, f"{SB451_PAYER}: ред 1.1, код 101", 10, True)
    s.text(20, 136, "Колона/ред", 9, True)
    s.text(45, 136, "Показател", 9, True)
    s.text(190, 136, "Сума", 9, True, "r")
    s.hline(20, 190, 138.5)
    y = 145.0
    for col, label, key in SB451_COLUMNS:
        if col == "6":
            s.text(45, y, SB451_CONTRIB + ":", 8.5, True)
            y += 6
        s.text(20, y, col, 9)
        s.text(45, y, label, 9)
        s.text(190, y, _amount_text(v, key), 9, False, "r")
        s.hline(20, 190, y + 2.5)
        y += 7.5
    for row, label, key in SB451_ROWS:
        s.text(20, y, f"ред {row}", 9)
        s.text(45, y, label, 9)
        s.text(190, y, _amount_text(v, key), 9, False, "r")
        s.hline(20, 190, y + 2.5)
        y += 7.5
    s.text(20, y + 10, f"Дата на предоставяне: 20.01.{int(v['tax_year']) + 1} г.", 9)
    s.text(130, y + 10, "Подпис на представляващия", 9)
    return s


def _sb_45_4_values(rng: random.Random) -> dict[str, Any]:
    name, female = make_person(rng)
    quarters = [_amount(rng, 800, 6_000) for _ in range(4)]
    gross = sum(quarters, Decimal(0))
    expenses = _q(gross * Decimal("0.25"))
    contrib = _q((gross - expenses) * Decimal("0.1378"))
    tax = _q((gross - expenses - contrib) * Decimal("0.10"))
    return {
        "payer_name": make_company(rng),
        "payer_eik": make_eik(rng),
        "recipient_name": name,
        "recipient_egn": make_egn(rng, female=female),
        "income_code": rng.choice(("601", "602", "603", "604")),
        "tax_year": str(rng.randint(2022, 2025)),
        "amount_q1": quarters[0],
        "amount_q2": quarters[1],
        "amount_q3": quarters[2],
        "amount_q4": quarters[3],
        "gross_total": gross,
        "statutory_expenses": expenses,
        "contributions_withheld": contrib,
        "tax_withheld": tax,
    }


def _draw_sb_45_4(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 25, "СЛУЖЕБНА БЕЛЕЖКА", 16, True, "c")
    s.text(105, 33, "по чл. 45, ал. 4 от Закона за данъците върху доходите на физическите лица",
           10, False, "c")  # fmt: skip
    s.text(105, 40, "за изплатени доходи извън трудово правоотношение", 10, False, "c")
    head = [
        ("Предприятие, изплатило дохода:", v["payer_name"]),
        ("ЕИК на предприятието:", v["payer_eik"]),
        ("Получател на дохода:", v["recipient_name"]),
        ("ЕГН на получателя:", v["recipient_egn"]),
        ("Код на вида доход:", v["income_code"]),
        ("За година:", v["tax_year"]),
    ]
    y = 54
    for label, value in head:
        s.text(20, y, label)
        s.text(125, y, value)
        y += 8
    s.text(20, y + 6, "Брутен доход по тримесечия", 10.5, True)
    y += 15
    for label, key in (
        ("Първо тримесечие:", "amount_q1"),
        ("Второ тримесечие:", "amount_q2"),
        ("Трето тримесечие:", "amount_q3"),
        ("Четвърто тримесечие:", "amount_q4"),
    ):
        s.text(20, y, label)
        s.text(125, y, fmt_money(v[key]) + " лв.")
        y += 8
    y += 4
    s.hline(20, 190, y - 5)
    for label, key in (("Общо брутен доход за годината:", "gross_total"),
                       ("Нормативно признати разходи:", "statutory_expenses"),
                       ("Удържани осигурителни вноски:", "contributions_withheld"),
                       ("Удържан данък:", "tax_withheld")):  # fmt: skip
        s.text(20, y, label)
        s.text(125, y, fmt_money(v[key]) + " лв.")
        y += 8
    s.text(20, y + 14, "Дата на издаване: 25.01.2026 г.", 9.5)
    s.text(140, y + 14, "Подпис и печат", 9.5)
    return s


def _smetka_values(rng: random.Random) -> dict[str, Any]:
    name, female = make_person(rng)
    gross = _amount(rng, 300, 9_000)
    pct = rng.choice((0, 25, 40, 60))
    taxable = _q(gross * (100 - pct) / 100)
    self_insured = rng.random() < 0.3
    contrib = Decimal("0.00") if self_insured else _q(taxable * Decimal("0.1378"))
    tax = _q((taxable - contrib) * Decimal("0.10"))
    return {
        "payer_name": make_company(rng),
        "payer_eik": make_eik(rng),
        "recipient_name": name,
        "recipient_egn": make_egn(rng, female=female),
        "payment_date": date(rng.randint(2022, 2025), rng.randint(1, 12), rng.randint(1, 28)),
        "gross_amount": gross,
        "expense_percent": Decimal(pct),
        "taxable_income": taxable,
        "contributions_withheld": contrib,
        "tax_withheld": tax,
        "net_amount": gross - contrib - tax,
        "payout_iban": make_iban(rng),
        "self_insured": self_insured,
    }


def _draw_smetka(v: dict[str, Any]) -> Sheet:
    s = Sheet()
    s.text(105, 25, "СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ", 16, True, "c")
    s.text(105, 33, "(съставя се при всяко изплащане на сума)", 10, False, "c")
    d: date = v["payment_date"]
    iban = v["payout_iban"]
    rows = [
        ("Платец (предприятие):", v["payer_name"]),
        ("ЕИК на платеца:", v["payer_eik"]),
        ("Получател на сумата:", v["recipient_name"]),
        ("ЕГН на получателя:", v["recipient_egn"]),
        ("Дата на плащане:", f"{d.day:02d}.{d.month:02d}.{d.year} г."),
        ("Брутна сума:", fmt_money(v["gross_amount"]) + " лв."),
        ("Процент нормативно признати разходи:", str(int(v["expense_percent"]))),
        ("Облагаем доход:", fmt_money(v["taxable_income"]) + " лв."),
        ("Осигурителни вноски:", fmt_money(v["contributions_withheld"]) + " лв."),
        ("Удържан данък:", fmt_money(v["tax_withheld"]) + " лв."),
        ("Нетна сума за изплащане:", fmt_money(v["net_amount"]) + " лв."),
        ("IBAN на получателя:", " ".join(iban[i : i + 4] for i in range(0, len(iban), 4))),
    ]
    y = 50
    for label, value in rows:
        s.text(20, y, label)
        s.text(125, y, value)
        y += 8
    s.text(20, y + 6, "Лицето е самоосигуряващо се: " + _yes_no(v["self_insured"]))
    s.text(20, y + 30, "Получил сумата: ______________", 9.5)
    s.text(120, y + 30, "Платец: ______________", 9.5)
    return s


_BUILDERS = {
    ("sb_45_1", "label_value"): (_sb_45_1_values, _draw_sb_45_1_label_value),
    ("sb_45_1", "stacked_table"): (_sb_45_1_values, _draw_sb_45_1_stacked_table),
    ("sb_45_4", "standard"): (_sb_45_4_values, _draw_sb_45_4),
    ("smetka_izplateni_sumi", "standard"): (_smetka_values, _draw_smetka),
}


def make_document(doc_type: str, layout: str, seed: int, index: int) -> SampleDoc:
    rng = random.Random(f"{seed}:{doc_type}:{layout}:{index}")
    values_fn, draw_fn = _BUILDERS[(doc_type, layout)]
    values = values_fn(rng)
    expected = _expected(values)
    if "payment_date" in values:
        expected["payment_date"] = values["payment_date"].isoformat()
    return SampleDoc(doc_type, layout, expected, render_pdf(draw_fn(values)))


_PROSE = [
    "общото",
    "събрание",
    "реши",
    "да",
    "одобри",
    "годишния",
    "отчет",
    "на",
    "сдружението",
    "след",
    "обсъждане",
    "на",
    "въпросите",
    "по",
    "дневния",
    "ред",
    "членовете",
    "гласуваха",
    "единодушно",
    "за",
    "предложението",
    "на",
    "управителния",
    "съвет",
    "следващата",
    "среща",
    "ще",
    "се",
    "проведе",
    "в",
    "градския",
    "център",
    "през",
    "месец",
    "октомври",
    "присъстващите",
    "се",
    "запознаха",
    "с",
    "проекта",
    "на",
    "бюджета",
    "и",
    "направиха",
    "бележки",
    "по",
    "раздела",
    "за",
    "разходите",
    "протоколът",
    "се",
    "подписва",
    "от",
    "председателя",
    "и",
    "секретаря",
    "на",
    "събранието",
]


def make_unknown(kind: str, seed: int, index: int) -> SampleDoc:
    """Documents that are not any supported type: random prose, or a rental-style contract that
    shares some labels (ЕГН, ЕИК) with the real forms."""
    rng = random.Random(f"{seed}:unknown:{kind}:{index}")
    s = Sheet()
    if kind == "prose":
        s.text(105, 25, "ПРОТОКОЛ ОТ ОБЩО СЪБРАНИЕ", 15, True, "c")
        y = 45
        for _ in range(28):
            line = " ".join(rng.choice(_PROSE) for _ in range(rng.randint(10, 14)))
            s.text(20, y, line[:95], 10)
            y += 7.5
    else:
        name, female = make_person(rng)
        s.text(105, 25, "ДОГОВОР ЗА НАЕМ", 16, True, "c")
        s.text(105, 33, "сключен между физически лица", 10, False, "c")
        s.text(20, 55, f"Наемодател: {name}")
        s.text(20, 63, f"ЕГН: {make_egn(rng, female=female)}")
        s.text(20, 71, f"Наемател: {make_company(rng)}")
        s.text(20, 79, f"ЕИК: {make_eik(rng)}")
        s.text(20, 91, f"Месечен наем: {fmt_money(_amount(rng, 300, 2000))} лв.")
        s.text(20, 99, "Срок на договора: 12 месеца")
        y = 115
        for _ in range(10):
            s.text(20, y, " ".join(rng.choice(_PROSE) for _ in range(12))[:95], 10)
            y += 7.5
    return SampleDoc("unknown", kind, {}, render_pdf(s))


# --------------------------------------------------------------------------- degradation

_BG = 70


def _to_bgr(img: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(img, cv2.COLOR_GRAY2BGR) if img.ndim == 2 else img


def with_margin(img: np.ndarray, frac: float = 0.07, bg: int = _BG) -> np.ndarray:
    h, w = img.shape[:2]
    py, px = int(h * frac), int(w * frac)
    return cv2.copyMakeBorder(img, py, py, px, px, cv2.BORDER_CONSTANT, value=(bg, bg, bg))


def rotate_scan(img: np.ndarray, angle: float) -> np.ndarray:
    """Scanner-style skew: rotated in the same frame, corners filled white."""
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_CUBIC, borderValue=(255, 255, 255))


def rotate_photo(img: np.ndarray, angle: float) -> np.ndarray:
    """Page lying slightly crooked on a dark surface."""
    padded = with_margin(_to_bgr(img), 0.08)
    h, w = padded.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(padded, m, (w, h), flags=cv2.INTER_CUBIC, borderValue=(_BG,) * 3)


def blur(img: np.ndarray, sigma: float = 1.3) -> np.ndarray:
    return cv2.GaussianBlur(img, (0, 0), sigma)


def shadow(img: np.ndarray, strength: float = 0.5) -> np.ndarray:
    """Diagonal illumination gradient: bright top-left, dark bottom-right."""
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    t = (xx / w + yy / h) / 2
    gain = 1.0 - strength * t
    out = img.astype(np.float32) * (gain if img.ndim == 2 else gain[..., None])
    return np.clip(out, 0, 255).astype(np.uint8)


def noisy(img: np.ndarray, rng: np.random.Generator, sigma: float = 10.0) -> np.ndarray:
    out = img.astype(np.float32) + rng.normal(0, sigma, img.shape).astype(np.float32)
    return np.clip(out, 0, 255).astype(np.uint8)


def perspective(img: np.ndarray, rng: np.random.Generator, max_shift: float = 0.04) -> np.ndarray:
    """Phone photo taken from an angle, page on a dark surface."""
    padded = with_margin(_to_bgr(img), 0.09)
    h, w = padded.shape[:2]
    src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    shifts = rng.uniform(-max_shift, max_shift, (4, 2)) * np.float32([w, h])
    dst = (src + shifts).astype(np.float32)
    m = cv2.getPerspectiveTransform(src, dst)
    return cv2.warpPerspective(padded, m, (w, h), flags=cv2.INTER_CUBIC, borderValue=(_BG,) * 3)


def encode(img: np.ndarray, fmt: str, quality: int = 85) -> bytes:
    if fmt == "png":
        ok, buf = cv2.imencode(".png", img)
    else:
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])
    assert ok
    return buf.tobytes()


def make_variant(base: np.ndarray, variant: str, seed: str) -> tuple[bytes, str]:
    """Returns (file bytes, extension) for one image variant of a clean render."""
    rng = np.random.default_rng(abs(hash_seed(seed)) % (2**32))
    if variant == "clean":
        return encode(base, "png"), "png"
    if variant == "rot_p5":
        return encode(rotate_scan(base, 5.0), "jpg", 85), "jpg"
    if variant == "rot_m5_photo":
        return encode(rotate_photo(base, -5.0), "jpg", 80), "jpg"
    if variant == "blur":
        return encode(blur(base, 1.2), "jpg", 85), "jpg"
    if variant == "shadow":
        return encode(shadow(base, 0.5), "jpg", 85), "jpg"
    if variant == "noisy_jpeg":
        return encode(noisy(base, rng, 10.0), "jpg", 35), "jpg"
    if variant == "perspective":
        return encode(perspective(base, rng), "jpg", 80), "jpg"
    raise ValueError(f"unknown variant {variant}")


def hash_seed(text: str) -> int:
    """Stable (process-independent) string hash for seeding."""
    h = 1469598103934665603
    for b in text.encode():
        h = ((h ^ b) * 1099511628211) % (1 << 64)
    return h


# --------------------------------------------------------------------------- set generation


def generate_set(
    out: Path,
    count: int = 3,
    seed: int = 1,
    variants: tuple[str, ...] = VARIANTS,
    unknown_count: int = 2,
    images: bool = True,
) -> list[dict[str, Any]]:
    out.mkdir(parents=True, exist_ok=True)
    docs: list[tuple[str, SampleDoc, str]] = []
    for doc_type, layout in LAYOUTS:
        for i in range(count):
            docs.append(
                (f"{doc_type}.{layout}.{i:02d}", make_document(doc_type, layout, seed, i), "")
            )
    for kind in ("prose", "rental"):
        for i in range(unknown_count):
            docs.append((f"unknown.{kind}.{i:02d}", make_unknown(kind, seed, i), ""))
    manifest: list[dict[str, Any]] = []
    for stem, doc, _ in docs:
        meta = {"doc_type": doc.doc_type, "layout": doc.layout, "fields": doc.expected}
        (out / f"{stem}.json").write_text(
            json.dumps(meta, ensure_ascii=False, indent=2, sort_keys=True), encoding="utf-8"
        )
        (out / f"{stem}.pdf").write_bytes(doc.pdf)
        manifest.append(_entry(stem, doc, f"{stem}.pdf", "pdf", "clean"))
        if not images:
            continue
        base = render_image(doc.pdf)
        for variant in variants:
            if doc.doc_type == "unknown" and variant not in ("clean", "rot_m5_photo", "shadow"):
                continue
            data, ext = make_variant(base, variant, f"{seed}:{stem}:{variant}")
            name = f"{stem}.{variant}.{ext}"
            (out / name).write_bytes(data)
            manifest.append(_entry(stem, doc, name, "image", variant))
    (out / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    return manifest


def _entry(stem: str, doc: SampleDoc, file: str, kind: str, variant: str) -> dict[str, Any]:
    return {
        "file": file,
        "expected": f"{stem}.json",
        "doc_type": doc.doc_type,
        "layout": doc.layout,
        "kind": kind,
        "variant": variant,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Generate synthetic Bulgarian tax test documents.")
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--count", type=int, default=3, help="documents per layout")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--no-images", action="store_true", help="PDFs only")
    args = ap.parse_args(argv)
    manifest = generate_set(args.out, args.count, args.seed, images=not args.no_images)
    print(f"wrote {len(manifest)} files + manifest.json to {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
