"""Synthetic test documents: obviously fake people and companies, valid-checksum identifiers.

    python -m docscan_bg.samples --out <dir> [--count N] [--seed S]

Every document is drawn once as a born-digital PDF (reportlab, real text layer) and rendered to
an image with pypdfium2; the image is then degraded (rotation, blur, shadow, JPEG noise,
perspective). Each document comes with its expected fields as JSON, plus a ``manifest.json``.
Mirrors the idea of libs/validation Synthetic: seeded, never real identifiers.

    python -m docscan_bg.samples --out <dir> --full [--seed S]

writes the full golden set (Q11): every layout at least 30 pages, with print styles (amount,
currency and date formats) and the extra capture conditions of ``CAPTURES`` (``generate_full_set``).
"""

from __future__ import annotations

import argparse
import io
import json
import os
import random
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import asdict, dataclass, field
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
    ("sb_45_5", "standard"),
    ("smetka_izplateni_sumi", "standard"),
    ("invoice", "standard"),
    ("bank_statement", "standard"),
    ("payroll", "standard"),
    ("nra_income_statement", "standard"),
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
    """An amount in the current print style (default: ``12 345,67``)."""
    style = current_style()
    text = _MONEY_FORMATS[style.money](d)
    return f"{text} {style.currency}" if style.currency else text


# --------------------------------------------------------------------------- print styles (Q11)

_MONEY_FORMATS = {
    "grouped_space": lambda d: f"{d:,.2f}".replace(",", " ").replace(".", ","),  # 12 345,67
    "grouped_dot": lambda d: f"{d:,.2f}".replace(",", " ").replace(".", ",").replace(" ", "."),
    "plain_comma": lambda d: f"{d:.2f}".replace(".", ","),  # 12345,67
    "plain_dot": lambda d: f"{d:.2f}",  # 12345.67
    "grouped_comma_dot": lambda d: f"{d:,.2f}",  # 12,345.67
}
# Currency text after the amount: leva before the euro changeover, euro after. Only on documents
# that print free-standing amounts (invoice, statement, payroll); the official forms' tables state
# the currency in the header, so their cells stay bare.
CURRENCIES = ("лв.", "лв", "BGN", "EUR", "€", "евро")
_DATE_FORMATS = {
    "dd.mm.yyyy": lambda d: f"{d.day:02d}.{d.month:02d}.{d.year}",
    "d.m.yyyy": lambda d: f"{d.day}.{d.month}.{d.year}",
    "dd/mm/yyyy": lambda d: f"{d.day:02d}/{d.month:02d}/{d.year}",
    "dd-mm-yyyy": lambda d: f"{d.day:02d}-{d.month:02d}-{d.year}",
    "dd.mm.yyyy г.": lambda d: f"{d.day:02d}.{d.month:02d}.{d.year} г.",
}
CURRENCY_LAYOUTS = frozenset({"invoice", "bank_statement", "payroll"})


class FontNotFoundError(RuntimeError):
    def __init__(self) -> None:
        super().__init__("no Cyrillic-capable TTF font found; set DOCSCAN_FONT")


class CheckDigitError(AssertionError):
    def __init__(self) -> None:
        super().__init__("an ЛНЧ check digit always exists")


class UnknownVariantError(ValueError):
    def __init__(self, variant: object) -> None:
        super().__init__(f"unknown variant {variant}")


@dataclass(frozen=True)
class PrintStyle:
    """How a document prints amounts and dates. The default is the original synthetic style;
    expected values never depend on it (they come from the generator's inputs)."""

    money: str = "grouped_space"
    currency: str = ""
    date: str = "dd.mm.yyyy"


_DEFAULT_STYLE = PrintStyle()
_STYLE: ContextVar[PrintStyle | None] = ContextVar("print_style", default=None)


def current_style() -> PrintStyle:
    return _STYLE.get() or _DEFAULT_STYLE


def pick_style(rng: random.Random, doc_type: str) -> PrintStyle:
    currency = ""
    if doc_type in CURRENCY_LAYOUTS and rng.random() < 0.75:
        currency = rng.choice(CURRENCIES)
    money, when = rng.choice(sorted(_MONEY_FORMATS)), rng.choice(sorted(_DATE_FORMATS))
    return PrintStyle(money, currency, when)


@contextmanager
def print_style(style: PrintStyle) -> Iterator[None]:
    token = _STYLE.set(style)
    try:
        yield
    finally:
        _STYLE.reset(token)


def _amount(rng: random.Random, lo: int, hi: int) -> Decimal:
    return Decimal(rng.randint(lo * 100, hi * 100)) / 100


# --------------------------------------------------------------------------- page drawing


# a text: kind "t", x, y, text, size, bold and align; a line: kind "l", x1, y and x2
type SheetItem = tuple[str, float, float, str, float, bool, str] | tuple[str, float, float, float]


@dataclass
class Sheet:
    """A page as drawing primitives in millimetres from the top-left corner."""

    items: list[SheetItem] = field(default_factory=list)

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
    raise FontNotFoundError


def render_pdf(sheet: Sheet) -> bytes:
    regular, bold = find_fonts()
    if "DocscanSans" not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont("DocscanSans", regular))
        pdfmetrics.registerFont(TTFont("DocscanSans-Bold", bold))
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(PAGE_W_MM * mm, PAGE_H_MM * mm), invariant=1)
    for it in sheet.items:
        if len(it) == 7:  # a text ("t"); the only other kind is a line ("l")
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
    style: PrintStyle | None = None  # None: the default style, not drawn at random


def _box(marked: bool) -> str:
    return "[X]" if marked else "[ ]"


def make_lnch(rng: random.Random) -> str:
    """A ten-digit foreigner's number (ЛНЧ) with a valid check digit."""
    nine = f"{rng.randint(100_000_000, 999_999_999)}"
    for d in range(10):
        if ids.is_valid_lnch(nine + str(d)):
            return nine + str(d)
    raise CheckDigitError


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
        if isinstance(v, Decimal):
            out[k] = f"{v:.2f}"
        elif isinstance(v, date):
            out[k] = v.isoformat()
        else:
            out[k] = v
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


# Payer box of образци № 3 and № 3а (order ЗМФ-996, ДВ 94/2019): the same three lines on both forms.
PAYER_NAME = "НАИМЕНОВАНИЕ/ИМЕ НА ПРЕДПРИЯТИЕТО ИЛИ НА САМООСИГУРЯВАЩОТО СЕ ЛИЦЕ"
PAYER_EIK = "ЕИК/Служебен № от регистъра на НАП"
PAYER_TD = "Териториална дирекция на НАП по регистрация"
_TD = ("София", "Пловдив", "Варна", "Бургас", "Велико Търново")

# Certificate under чл. 45, ал. 5 (образец № 3): the four column headers (two lines each) and rows
# 1 to 4. Templates anchor on these texts. A column's field suffix is the key part after
# "income_".
SB455_COLUMNS = (
    ("301", "301"),
    ("от 302 до 305", "302_305"),
    ("306 и 307", "306_307"),
    ("от 401 до 403", "401_403"),
)
SB455_ROWS = (
    ("1", ("Размер на изплатения доход",), "income"),
    (
        "2",
        ("Удържани задължителни осигурителни", "вноски за сметка на лицето по КСО и ЗЗО"),
        "contributions",
    ),
    ("3", ("Авансово удържан данък по чл. 43 от ЗДДФЛ",), "tax"),
    ("4", ("Авансово удържан данък по чл. 44 от ЗДДФЛ",), "tax"),
)
SB455_X = (97.0, 125.0, 153.0, 181.0)  # column centres in mm


def _payer(rng: random.Random) -> dict[str, Any]:
    name, female = make_person(rng)
    return {
        "payer_name": make_company(rng),
        "payer_eik": make_eik(rng),
        "recipient_name": name,
        "recipient_egn": make_lnch(rng) if rng.random() < 0.15 else make_egn(rng, female=female),
    }


def _sb_45_5_values(rng: random.Random) -> dict[str, Any]:
    """One to three filled columns; business columns carry contributions (row 2) and tax under чл.
    43 (row 3), the rent column only the tax under чл. 44 (row 4)."""
    values = _payer(rng)
    values["tax_year"] = str(rng.randint(2022, 2025))
    values["_td"] = rng.choice(_TD)
    picked = rng.sample(range(4), rng.randint(1, 3))
    for i in sorted(picked):
        suffix = SB455_COLUMNS[i][1]
        gross = _amount(rng, 800, 40_000)
        if suffix == "401_403":
            values[f"income_{suffix}"] = gross
            values[f"tax_{suffix}"] = _q(gross * Decimal("0.90") * Decimal("0.10"))
            continue
        rate = {"301": Decimal("0.60"), "302_305": Decimal("0.40"), "306_307": Decimal("0.25")}[
            suffix
        ]
        taxable = gross - _q(gross * rate)
        contrib = _q(taxable * Decimal("0.1378")) if rng.random() < 0.7 else Decimal("0.00")
        values[f"income_{suffix}"] = gross
        values[f"contributions_{suffix}"] = contrib
        values[f"tax_{suffix}"] = _q((taxable - contrib) * Decimal("0.10"))
    return values


def _payer_box(s: Sheet, v: dict[str, Any], y: float) -> float:
    """The payer box: the name under its caption (the caption fills the width), then EIK and the NRA
    office."""
    s.text(20, y, PAYER_NAME, 8)
    s.text(20, y + 5.5, v["payer_name"], 10)
    s.text(20, y + 12, PAYER_EIK + ":", 8.5)
    s.text(112, y + 12, v["payer_eik"], 10)
    s.text(20, y + 18, PAYER_TD + ":", 8.5)
    s.text(112, y + 18, v["_td"], 10)
    return y + 18


def _sb_45_5_cell(v: dict[str, Any], row: str, suffix: str) -> str:
    rent = suffix == "401_403"
    if (row == "4") != rent and row in ("3", "4"):
        return ""
    if row == "2" and rent:
        return ""
    key = {"1": "income", "2": "contributions", "3": "tax", "4": "tax"}[row] + "_" + suffix
    return _amount_text(v, key)


def _draw_sb_45_5(v: dict[str, Any]) -> Sheet:
    """образец № 3: payer box, title, person, then the 4 x 4 table (rows 1 to 4, one column per code
    group)."""
    s = Sheet()
    _payer_box(s, v, 22)
    s.text(105, 56, "СЛУЖЕБНА БЕЛЕЖКА", 15, True, "c")
    s.text(
        105, 63, "за доходи от друга стопанска дейност и/или от наем или от друго", 10, False, "c"
    )
    s.text(105, 69, "възмездно предоставяне за ползване на права или имущество", 10, False, "c")
    s.text(105, 75, "(по чл. 45, ал. 5 от ЗДДФЛ)", 10, False, "c")
    s.text(20, 88, "Настоящата служебна бележка се издава на:", 9.5)
    s.text(20, 96, "Собствено име, презиме и фамилно име:", 9.5)
    s.text(112, 96, v["recipient_name"])
    s.text(20, 104, "ЕГН/ЛНЧ/Сл. № от регистъра на НАП:", 9.5)
    s.text(112, 104, v["recipient_egn"])
    s.text(
        20,
        114,
        f"в уверение на това, че през {v['tax_year']} година е придобил/а облагаем доход,",
        9.5,
    )
    s.text(20, 120, "както следва:", 9.5)
    s.hline(15, 195, 126)
    s.text(16, 132, "№", 8, True)
    s.text(22, 132, "Вид на дохода", 8, True)
    for (label, _), x in zip(SB455_COLUMNS, SB455_X, strict=True):
        s.text(x, 132, "Доходи с код", 8, True, "c")
        s.text(x, 137, label, 8, True, "c")
    s.hline(15, 195, 140)
    y = 147.0
    for row, lines, _ in SB455_ROWS:
        s.text(16, y, row, 8.5)
        for k, text in enumerate(lines):
            s.text(22, y + 5 * k, text, 8)
        for (_, suffix), x in zip(SB455_COLUMNS, SB455_X, strict=True):
            s.text(x, y, _sb_45_5_cell(v, row, suffix), 8.5, False, "c")
        y += 5 * len(lines) + 4
        s.hline(15, 195, y - 3)
    s.text(
        20,
        y + 6,
        "Забележки: 1. Служебната бележка се издава при поискване от лицето, в 14-дневен срок.",
        7.5,
    )
    s.text(
        20,
        y + 11,
        "3. На ред 1 се посочва брутният размер на изплатения доход от съответния код.",
        7.5,
    )
    s.text(20, y + 22, f"Дата на предоставяне: 20.01.{int(v['tax_year']) + 1} г.", 9)
    s.text(120, y + 22, "Подпис на представляващия", 9)
    return s


# Сметка за изплатени суми (образец № 3а): rows 1 to 9 (row 6 with 6.1 to 6.3). The first text is
# the row label on the value's line, the second (optional) the explanation printed under it.
SMETKA_ROWS = (
    ("1", "Сума по тази сметка", "", "gross_amount"),
    (
        "2",
        "Нормативно признати разходи за дейността",
        "(10%, 25%, 40% или 60% от ред 1)",
        "statutory_expenses",
    ),
    ("3", "Облагаем доход по тази сметка", "(ред 1 – ред 2)", "taxable_income"),
    ("4", "Облагаема част от сумата на ред 3", "(попълва се от физическото лице)", "taxable_part"),
    (
        "5",
        "Осигурителен доход от сумата по тази сметка",
        "(попълва се от физическото лице)",
        "insurable_income",
    ),
    (
        "6",
        "Задължителни осигурителни вноски върху осигурителния доход",
        "от ред 5 за сметка на осигуреното лице",
        "contributions_withheld",
    ),
    ("7", "Сума, подлежаща на авансово облагане", "(ред 4 – ред 6)", "advance_base"),
    ("8", "Удържан авансов данък", "(ред 7 х 10%)", "tax_withheld"),
    ("9", "Сума за получаване", "(ред 1 – ред 6 – ред 8)", "net_amount"),
)
_QUARTERS = ("І-во тр.", "ІІ-ро тр.", "ІІІ-то тр.", "ІV-то тр.")


def _smetka_values(rng: random.Random) -> dict[str, Any]:
    """One payment: the rate of row 2 is 10% (rent: rows 5 and 6 empty) or 25, 40, 60% (business); a
    payment in the fourth quarter has no tax unless the person asked (here: half of them)."""
    values = _payer(rng)
    year = rng.randint(2022, 2025)
    quarter = rng.randint(1, 4)
    pct = rng.choice((10, 25, 40, 60))
    gross = _amount(rng, 300, 9_000)
    expenses = _q(gross * pct / 100)
    taxable = gross - expenses
    contrib = Decimal("0.00") if pct == 10 else _q(taxable * Decimal("0.1378"))
    base = taxable - contrib
    tax = Decimal("0.00") if quarter == 4 and rng.random() < 0.5 else _q(base * Decimal("0.10"))
    values.update(
        {
            "contract_number": f"{rng.randint(1, 250)}/{year}",
            "contract_date": date(year, rng.randint(1, 12), rng.randint(1, 28)),
            "_td": rng.choice(_TD),
            "_quarter": quarter,
            "gross_amount": gross,
            "statutory_expenses": expenses,
            "taxable_income": taxable,
            "taxable_part": taxable,
            "advance_base": base,
            "tax_withheld": tax,
            "net_amount": gross - contrib - tax,
        }
    )
    if pct != 10:  # note 2 of the form: rows 5 and 6 are not filled for rent
        values["insurable_income"] = taxable
        values["contributions_withheld"] = contrib
    return values


def _draw_smetka(v: dict[str, Any]) -> Sheet:
    """образец № 3а: payer box, title, the self-insured note, person, contract, quarter boxes, rows
    1 to 9."""
    s = Sheet()
    _payer_box(s, v, 20)
    s.text(105, 50, "СМЕТКА ЗА ИЗПЛАТЕНИ СУМИ", 15, True, "c")
    s.text(105, 56, "по чл. 45, ал. 4 от ЗДДФЛ", 10, False, "c")
    s.text(
        20,
        63,
        "Този образец не се попълва, когато получателят на дохода е самоосигуряващо се лице",
        7.5,
    )
    s.text(
        20,
        67,
        "и е декларирало това обстоятелство с писмена декларация пред платеца на дохода",
        7.5,
    )
    s.text(20, 75, "Настоящата сметка се издава на:", 9)
    s.text(20, 82, "Собствено име, презиме и фамилно име:", 9)
    s.text(112, 82, v["recipient_name"])
    s.text(20, 89, "ЕГН/ЛН/ЛНЧ/Сл. № от регистъра на НАП:", 9)
    s.text(112, 89, v["recipient_egn"])
    s.text(20, 96, "Съгласно договор №", 9)
    s.text(112, 96, v["contract_number"])
    d: date = v["contract_date"]
    s.text(20, 103, "Дата на договора:", 9)
    s.text(112, 103, _date_text(d))
    boxes = "   ".join(f"{_box(i + 1 == v['_quarter'])} {q}" for i, q in enumerate(_QUARTERS))
    s.text(20, 110, "през периода: " + boxes, 9)
    s.text(
        20,
        115,
        "(отбележете тримесечието, през което е изплатена сумата по тази сметка) е изплатена:",
        7.5,
    )
    s.hline(15, 195, 119)
    y = 126.0
    for row, label, note, key in SMETKA_ROWS:
        s.text(16, y, row, 9)
        s.text(24, y, label, 9)
        s.text(192, y, _amount_text(v, key), 9.5, False, "r")
        if note:
            s.text(24, y + 4.5, note, 7.5)
        y += 11 if note else 8
        if row == "5":
            s.text(24, y, "ДОПЪЛНИТЕЛНИ ДАННИ, КОИТО СЕ ПОПЪЛВАТ ОТ ФИЗИЧЕСКОТО ЛИЦЕ", 7.5, True)
            s.text(
                24,
                y + 4.5,
                "Лице с намалена работоспособност: [ ] да  [X] не     Пенсионер съм: [ ] да",
                7.5,
            )
            y += 12
    s.text(20, y + 8, f"Дата на предоставяне: {d.day:02d}.{d.month:02d}.{d.year} г.", 9)
    s.text(120, y + 8, "Подпис на представляващия", 9)
    return s


# --------------------------------------------------------------------------- firm documents (AX11)
# What firms receive most for bookkeeping: invoices (sales and purchase alike: which side is the
# client is the firm's choice, not the scanner's), bank statements and payroll summaries. Made-up
# companies, valid-checksum identifiers and IBANs with the reserved TEST bank code only.

_BANKS = ("Тестова Банка АД", "Примерна Банка АД", "Образцова Банка АД")
_GOODS = ("Счетоводни услуги", "Консумативи", "Наем на техника", "Абонамент", "Транспорт")
_TRANSFERS = ("Превод от клиент", "Превод към доставчик", "Такса обслужване", "Вноска в брой")


def _date_text(d: date) -> str:
    return _DATE_FORMATS[current_style().date](d)


def _labelled(s: Sheet, y: float, label: str, value: str, right: bool = False) -> None:
    """A label at the left and its value at x = 112 mm (or right-aligned at 192 mm)."""
    s.text(24, y, label, 9)
    if right:
        s.text(192, y, value, 9.5, False, "r")
    else:
        s.text(112, y, value, 10)


def _invoice_values(rng: random.Random) -> dict[str, Any]:
    year = rng.randint(2024, 2026)
    lines = [(rng.choice(_GOODS), _amount(rng, 20, 3_000)) for _ in range(rng.randint(1, 4))]
    base = sum((a for _, a in lines), Decimal("0.00"))
    vat = _q(base * Decimal("0.20"))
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
    _labelled(s, 40, "Номер на фактурата:", v["invoice_number"])
    _labelled(s, 47, "Дата на издаване:", _date_text(v["invoice_date"]))
    _labelled(s, 58, "Наименование на доставчика:", v["supplier_name"])
    _labelled(s, 65, "ЕИК на доставчика:", v["supplier_eik"])
    _labelled(s, 72, "ДДС номер на доставчика:", v["supplier_vat_number"])
    _labelled(s, 83, "Наименование на получателя:", v["recipient_name"])
    _labelled(s, 90, "ЕИК на получателя:", v["recipient_eik"])
    s.hline(15, 195, 98)
    s.text(24, 104, "Наименование на стоката или услугата", 8.5, True)
    s.text(192, 104, "Стойност", 8.5, True, "r")
    y = 112.0
    for name, amount in v["_lines"]:
        s.text(24, y, name, 9)
        s.text(192, y, fmt_money(amount), 9, False, "r")
        y += 7
    s.hline(15, 195, y)
    _labelled(s, y + 8, "Данъчна основа:", fmt_money(v["tax_base"]), right=True)
    _labelled(s, y + 15, "Сума на ДДС:", fmt_money(v["vat_amount"]), right=True)
    _labelled(s, y + 22, "Сума за плащане:", fmt_money(v["total_amount"]), right=True)
    s.text(24, y + 36, "Основание на сделката: продажба", 8)
    return s


def _bank_statement_values(rng: random.Random) -> dict[str, Any]:
    year, month = rng.randint(2024, 2026), rng.randint(1, 12)
    opening = _amount(rng, 0, 60_000)
    moves = [(rng.choice(_TRANSFERS), _amount(rng, 5, 8_000)) for _ in range(rng.randint(2, 6))]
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
    _labelled(s, 44, "Титуляр:", v["account_holder"])
    _labelled(s, 51, "IBAN:", v["iban"])
    _labelled(s, 58, "Период от:", _date_text(v["period_from"]))
    _labelled(s, 65, "Период до:", _date_text(v["period_to"]))
    _labelled(s, 76, "Начално салдо:", fmt_money(v["opening_balance"]), right=True)
    s.hline(15, 195, 82)
    s.text(24, 88, "Движения по сметката", 8.5, True)
    y = 96.0
    for text, amount in v["_moves"]:
        s.text(24, y, text, 9)
        s.text(192, y, fmt_money(amount), 9, False, "r")
        y += 7
    s.hline(15, 195, y)
    _labelled(s, y + 8, "Общо дебит:", fmt_money(v["total_debit"]), right=True)
    _labelled(s, y + 15, "Общо кредит:", fmt_money(v["total_credit"]), right=True)
    _labelled(s, y + 22, "Крайно салдо:", fmt_money(v["closing_balance"]), right=True)
    return s


def _payroll_values(rng: random.Random) -> dict[str, Any]:
    year, month = rng.randint(2024, 2026), rng.randint(1, 12)
    people = [(make_person(rng)[0], _amount(rng, 1_100, 6_000)) for _ in range(rng.randint(2, 6))]
    gross = sum((g for _, g in people), Decimal("0.00"))
    contributions = _q(gross * Decimal("0.1378"))
    tax = _q((gross - contributions) * Decimal("0.10"))
    return {
        "employer_name": make_company(rng),
        "employer_eik": make_eik(rng),
        "payroll_period": f"{month:02d}.{year}",
        "employee_count": str(len(people)),
        "gross_total": gross,
        "contributions_total": contributions,
        "tax_total": tax,
        "net_total": gross - contributions - tax,
        "_people": people,
    }


def _draw_payroll(v: dict[str, Any]) -> Sheet:
    """A payroll summary (ведомост): employer, month, one line per employee, then the totals."""
    s = Sheet()
    s.text(105, 22, "ВЕДОМОСТ ЗА ЗАПЛАТИ", 15, True, "c")
    _labelled(s, 34, "Наименование на работодателя:", v["employer_name"])
    _labelled(s, 41, "ЕИК на работодателя:", v["employer_eik"])
    _labelled(s, 48, "За месец:", v["payroll_period"])
    _labelled(s, 55, "Брой служители:", v["employee_count"])
    s.hline(15, 195, 61)
    s.text(24, 67, "Служител", 8.5, True)
    s.text(192, 67, "Брутно", 8.5, True, "r")
    y = 75.0
    for name, amount in v["_people"]:
        s.text(24, y, name, 9)
        s.text(192, y, fmt_money(amount), 9, False, "r")
        y += 7
    s.hline(15, 195, y)
    _labelled(s, y + 8, "Общо брутно възнаграждение:", fmt_money(v["gross_total"]), right=True)
    _labelled(
        s, y + 15, "Осигурителни вноски за сметка на служителите:",
        fmt_money(v["contributions_total"]), right=True,
    )  # fmt: skip
    _labelled(s, y + 22, "Удържан данък общо:", fmt_money(v["tax_total"]), right=True)
    _labelled(s, y + 29, "Общо за изплащане:", fmt_money(v["net_total"]), right=True)
    return s


# ---------------------------------------------------------------- NRA income statement (K18)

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
    amount = _amount(rng, 500, 45_000)
    contributions = _q(amount * Decimal("0.1378")) if code in ("101", "102") else Decimal("0.00")
    tax = _q((amount - contributions) * Decimal("0.10")) - Decimal(rng.randint(0, 20))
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
    _labelled(s, 42, "Собствено име, презиме и фамилно име:", v["person_name"])
    _labelled(s, 49, "ЕГН/ЛН/ЛНЧ:", v["person_egn"])
    _labelled(s, 56, "Данъчна година:", v["tax_year"])
    _labelled(s, 63, "Дата на справката:", _date_text(v["statement_date"]))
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


_BUILDERS = {
    ("sb_45_1", "label_value"): (_sb_45_1_values, _draw_sb_45_1_label_value),
    ("sb_45_1", "stacked_table"): (_sb_45_1_values, _draw_sb_45_1_stacked_table),
    ("sb_45_5", "standard"): (_sb_45_5_values, _draw_sb_45_5),
    ("smetka_izplateni_sumi", "standard"): (_smetka_values, _draw_smetka),
    ("invoice", "standard"): (_invoice_values, _draw_invoice),
    ("bank_statement", "standard"): (_bank_statement_values, _draw_bank_statement),
    ("payroll", "standard"): (_payroll_values, _draw_payroll),
    ("nra_income_statement", "standard"): (_nra_values, _draw_nra),
}


def make_nra_statement(values: dict[str, Any]) -> SampleDoc:
    """A statement from explicit values (tests: more rows than the template reads, odd rows)."""
    return SampleDoc(
        "nra_income_statement", "standard", _expected(values), render_pdf(_draw_nra(values))
    )


def make_document(
    doc_type: str, layout: str, seed: int, index: int, styled: bool = False
) -> SampleDoc:
    """One document. ``styled`` draws a print style from its own random stream, so the values
    (and the expected fields) are the same with and without it."""
    rng = random.Random(f"{seed}:{doc_type}:{layout}:{index}")
    values_fn, draw_fn = _BUILDERS[(doc_type, layout)]
    values = values_fn(rng)
    style = None
    if styled:
        style = pick_style(random.Random(f"{seed}:{doc_type}:{layout}:{index}:style"), doc_type)
    with print_style(style or _DEFAULT_STYLE):
        pdf = render_pdf(draw_fn(values))
    return SampleDoc(doc_type, layout, _expected(values), pdf, style)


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
        y: float = 45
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
    blurred: np.ndarray = cv2.GaussianBlur(img, (0, 0), sigma)
    return blurred


def shadow(img: np.ndarray, strength: float = 0.5) -> np.ndarray:
    """Diagonal illumination gradient: bright top-left, dark bottom-right."""
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    t = (xx / w + yy / h) / 2
    gain = 1.0 - strength * t
    out = img.astype(np.float32) * (gain if img.ndim == 2 else gain[..., None])
    shaded: np.ndarray = np.clip(out, 0, 255).astype(np.uint8)
    return shaded


def noisy(img: np.ndarray, rng: np.random.Generator, sigma: float = 10.0) -> np.ndarray:
    out = img.astype(np.float32) + rng.normal(0, sigma, img.shape).astype(np.float32)
    return np.clip(out, 0, 255).astype(np.uint8)


def perspective(img: np.ndarray, rng: np.random.Generator, max_shift: float = 0.04) -> np.ndarray:
    """Phone photo taken from an angle, page on a dark surface."""
    padded = with_margin(_to_bgr(img), 0.09)
    h, w = padded.shape[:2]
    src = np.array([[0, 0], [w, 0], [w, h], [0, h]], dtype=np.float32)
    shifts = rng.uniform(-max_shift, max_shift, (4, 2)) * np.array([w, h], dtype=np.float32)
    dst = (src + shifts).astype(np.float32)
    m = cv2.getPerspectiveTransform(src, dst)
    return cv2.warpPerspective(padded, m, (w, h), flags=cv2.INTER_CUBIC, borderValue=(_BG,) * 3)


def rescale(img: np.ndarray, factor: float) -> np.ndarray:
    """Another capture resolution: 0.7 of the 150 dpi render is about 105 dpi."""
    h, w = img.shape[:2]
    size = (max(1, round(w * factor)), max(1, round(h * factor)))
    return cv2.resize(img, size, interpolation=cv2.INTER_AREA if factor < 1 else cv2.INTER_CUBIC)


@dataclass(frozen=True)
class Capture:
    """One capture condition, applied in this order: scale, rotation (as a scan in the same frame,
    or as a photo of the page on a dark surface), perspective, shadow, blur, noise, JPEG."""

    name: str
    scale: float = 1.0
    rotate: float = 0.0
    photo: bool = False
    perspective: float = 0.0
    shadow: float = 0.0
    blur: float = 0.0
    noise: float = 0.0
    quality: int = 85


# Capture conditions of the full golden set beyond the seven classic VARIANTS (Q11).
CAPTURES = (
    Capture("rot_m2_scan", rotate=-2.0, quality=90),
    Capture("rot_p3_photo", rotate=3.0, photo=True, quality=80),
    Capture("blur_strong", blur=1.8),
    Capture("noise_light", noise=6.0, quality=60),
    Capture("jpeg_q20", quality=20),
    Capture("scale_70", scale=0.7),
    Capture("scale_130", scale=1.3),
    Capture("perspective_strong", perspective=0.06, quality=80),
    Capture("shadow_strong", shadow=0.65),
    Capture(
        "phone_mix",
        rotate=-2.0,
        photo=True,
        perspective=0.03,
        shadow=0.35,
        blur=0.8,
        noise=5.0,
        quality=70,
    ),
)
_CAPTURES = {c.name: c for c in CAPTURES}


def apply_capture(base: np.ndarray, cap: Capture, rng: np.random.Generator) -> bytes:
    img = rescale(base, cap.scale) if cap.scale != 1.0 else base
    if cap.rotate and cap.photo:
        img = rotate_photo(img, cap.rotate)
    elif cap.rotate:
        img = rotate_scan(img, cap.rotate)
    if cap.perspective:
        img = perspective(img, rng, cap.perspective)
    if cap.shadow:
        img = shadow(img, cap.shadow)
    if cap.blur:
        img = blur(img, cap.blur)
    if cap.noise:
        img = noisy(img, rng, cap.noise)
    return encode(img, "jpg", cap.quality)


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
    if variant in _CAPTURES:
        return apply_capture(base, _CAPTURES[variant], rng), "jpg"
    raise UnknownVariantError(variant)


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
    """The classic set: every document as a PDF and in every one of ``variants``."""
    plan: list[tuple[str, SampleDoc, tuple[str, ...]]] = []
    for doc_type, layout in LAYOUTS:
        for i in range(count):
            doc = make_document(doc_type, layout, seed, i)
            plan.append((f"{doc_type}.{layout}.{i:02d}", doc, variants if images else ()))
    unknown_variants = tuple(v for v in variants if v in ("clean", "rot_m5_photo", "shadow"))
    for kind in ("prose", "rental"):
        for i in range(unknown_count):
            doc = make_unknown(kind, seed, i)
            plan.append((f"unknown.{kind}.{i:02d}", doc, unknown_variants if images else ()))
    return _write_set(out, seed, plan)


FULL_SEED = 2026  # held out: templates were tuned on seeds 1 and 7, the fast set uses 42
FULL_DOCS_PER_LAYOUT = 8
FULL_CAPTURES_PER_DOC = 2
ALL_CAPTURES = (*(v for v in VARIANTS if v != "clean"), *(c.name for c in CAPTURES))


def full_set_plan(docs: int = FULL_DOCS_PER_LAYOUT) -> dict[int, tuple[str, ...]]:
    """Variants per document index: the clean render plus two capture conditions, rotating
    through ``ALL_CAPTURES`` so that 8 documents see each of the 16 conditions once."""
    n = len(ALL_CAPTURES)
    return {
        i: ("clean", *(ALL_CAPTURES[(i * FULL_CAPTURES_PER_DOC + k) % n]
                       for k in range(FULL_CAPTURES_PER_DOC)))
        for i in range(docs)
    }  # fmt: skip


def generate_full_set(
    out: Path, seed: int = FULL_SEED, docs: int = FULL_DOCS_PER_LAYOUT, unknown_count: int = 2
) -> list[dict[str, Any]]:
    """The full golden set (Q11): per layout ``docs`` documents in a random print style, each as
    a PDF, a clean image and two capture conditions (8 documents: 32 pages per layout)."""
    plan_by_index = full_set_plan(docs)
    plan: list[tuple[str, SampleDoc, tuple[str, ...]]] = []
    for doc_type, layout in LAYOUTS:
        for i in range(docs):
            doc = make_document(doc_type, layout, seed, i, styled=True)
            plan.append((f"{doc_type}.{layout}.{i:02d}", doc, plan_by_index[i]))
    for kind in ("prose", "rental"):
        for i in range(unknown_count):
            doc = make_unknown(kind, seed, i)
            plan.append((f"unknown.{kind}.{i:02d}", doc, plan_by_index[i % docs]))
    return _write_set(out, seed, plan)


def _write_set(
    out: Path, seed: int, plan: list[tuple[str, SampleDoc, tuple[str, ...]]]
) -> list[dict[str, Any]]:
    out.mkdir(parents=True, exist_ok=True)
    manifest: list[dict[str, Any]] = []
    for stem, doc, variants in plan:
        meta = {"doc_type": doc.doc_type, "layout": doc.layout, "fields": doc.expected}
        (out / f"{stem}.json").write_text(
            json.dumps(meta, ensure_ascii=False, indent=2, sort_keys=True), encoding="utf-8"
        )
        (out / f"{stem}.pdf").write_bytes(doc.pdf)
        manifest.append(_entry(stem, doc, f"{stem}.pdf", "pdf", "clean"))
        if not variants:
            continue
        base = render_image(doc.pdf)
        for variant in variants:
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
        **({"style": asdict(doc.style)} if doc.style is not None else {}),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Generate synthetic Bulgarian tax test documents.")
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--count", type=int, default=3, help="documents per layout")
    ap.add_argument("--seed", type=int, help=f"default 1, or {FULL_SEED} with --full")
    ap.add_argument("--no-images", action="store_true", help="PDFs only")
    ap.add_argument("--full", action="store_true", help="full golden set (Q11)")
    args = ap.parse_args(argv)
    if args.full:
        manifest = generate_full_set(args.out, FULL_SEED if args.seed is None else args.seed)
    else:
        seed = 1 if args.seed is None else args.seed
        manifest = generate_set(args.out, args.count, seed, images=not args.no_images)
    print(f"wrote {len(manifest)} files + manifest.json to {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
