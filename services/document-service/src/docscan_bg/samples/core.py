"""What every synthetic document shares: made-up people and companies with valid-checksum
identifiers, print styles (amount, currency and date formats), the page as drawing primitives and
its rendering to a PDF with a text layer and to an image. Never a real identifier."""

from __future__ import annotations

import io
import os
import random
from collections.abc import Callable, Iterable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any

import numpy as np
import pypdfium2 as pdfium
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from docscan_bg import identifiers as ids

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

# How one layout is made: the values of a document from a random stream, and its page.
type Values = dict[str, Any]
type Builder = tuple[Callable[[random.Random], Values], Callable[[Values], Sheet]]


class FontNotFoundError(RuntimeError):
    def __init__(self) -> None:
        super().__init__("no Cyrillic-capable TTF font found; set DOCSCAN_FONT")


class CheckDigitError(AssertionError):
    def __init__(self) -> None:
        super().__init__("an ЛНЧ check digit always exists")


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


def make_lnch(rng: random.Random) -> str:
    """A ten-digit foreigner's number (ЛНЧ) with a valid check digit."""
    nine = f"{rng.randint(100_000_000, 999_999_999)}"
    for d in range(10):
        if ids.is_valid_lnch(nine + str(d)):
            return nine + str(d)
    raise CheckDigitError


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


def to_cents(d: Decimal) -> Decimal:
    return d.quantize(CENT, rounding=ROUND_HALF_UP)


def make_amount(rng: random.Random, lo: int, hi: int) -> Decimal:
    return Decimal(rng.randint(lo * 100, hi * 100)) / 100


@dataclass(frozen=True)
class PrintStyle:
    """How a document prints amounts and dates. The default is the original synthetic style;
    expected values never depend on it (they come from the generator's inputs)."""

    money: str = "grouped_space"
    currency: str = ""
    date: str = "dd.mm.yyyy"


MONEY_FORMATS = {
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


DATE_FORMATS = {
    "dd.mm.yyyy": lambda d: f"{d.day:02d}.{d.month:02d}.{d.year}",
    "d.m.yyyy": lambda d: f"{d.day}.{d.month}.{d.year}",
    "dd/mm/yyyy": lambda d: f"{d.day:02d}/{d.month:02d}/{d.year}",
    "dd-mm-yyyy": lambda d: f"{d.day:02d}-{d.month:02d}-{d.year}",
    "dd.mm.yyyy г.": lambda d: f"{d.day:02d}.{d.month:02d}.{d.year} г.",
}


DEFAULT_STYLE = PrintStyle()


_STYLE: ContextVar[PrintStyle | None] = ContextVar("print_style", default=None)


def current_style() -> PrintStyle:
    return _STYLE.get() or DEFAULT_STYLE


def pick_style(rng: random.Random, with_currency: bool) -> PrintStyle:
    """A print style at random; ``with_currency``: the document prints a currency after amounts."""
    currency = ""
    if with_currency and rng.random() < 0.75:
        currency = rng.choice(CURRENCIES)
    money, when = rng.choice(sorted(MONEY_FORMATS)), rng.choice(sorted(DATE_FORMATS))
    return PrintStyle(money, currency, when)


@contextmanager
def print_style(style: PrintStyle) -> Iterator[None]:
    token = _STYLE.set(style)
    try:
        yield
    finally:
        _STYLE.reset(token)


def fmt_money(d: Decimal) -> str:
    """An amount in the current print style (default: ``12 345,67``)."""
    style = current_style()
    text = MONEY_FORMATS[style.money](d)
    return f"{text} {style.currency}" if style.currency else text


def date_text(d: date) -> str:
    return DATE_FORMATS[current_style().date](d)


# a text: kind "t", x, y, text, size, bold and align; a line: kind "l", x1, y and x2
type SheetItem = tuple[str, float, float, str, float, bool, str] | tuple[str, float, float, float]
A4 = (PAGE_W_MM, PAGE_H_MM)
A4_LANDSCAPE = (PAGE_H_MM, PAGE_W_MM)
A5 = (148.0, 210.0)
A5_LANDSCAPE = (210.0, 148.0)
STRIP = (80.0, 200.0)  # a till receipt


@dataclass
class Sheet:
    """A page as drawing primitives in millimetres from the top-left corner."""

    items: list[SheetItem] = field(default_factory=list)
    size: tuple[float, float] = A4  # page width and height in millimetres

    def text(self, x: float, y: float, s: str, size: float = 10.5, bold: bool = False,
             align: str = "l") -> None:  # fmt: skip
        self.items.append(("t", x, y, s, size, bold, align))

    def hline(self, x1: float, x2: float, y: float) -> None:
        self.items.append(("l", x1, y, x2))

    def rows(self, y: float, pairs: Iterable[tuple[str, str]], step: float = 7.0) -> float:
        """Label and value lines from ``y`` down; returns the y of the next line."""
        for label, value in pairs:
            draw_labelled(self, y, label, value)
            y += step
        return y

    def amounts(self, y: float, pairs: Iterable[tuple[str, Decimal]], step: float = 7.0) -> float:
        """Label and right-aligned amount lines from ``y`` down; returns the next y."""
        for label, value in pairs:
            draw_labelled(self, y, label, fmt_money(value), right=True)
            y += step
        return y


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
    width, height = sheet.size
    c = canvas.Canvas(buf, pagesize=(width * mm, height * mm), invariant=1)
    for it in sheet.items:
        if len(it) == 7:  # a text ("t"); the only other kind is a line ("l")
            _, x, y, s, size, is_bold, align = it
            c.setFont("DocscanSans-Bold" if is_bold else "DocscanSans", size)
            py = (height - y) * mm
            if align == "c":
                c.drawCentredString(x * mm, py, s)
            elif align == "r":
                c.drawRightString(x * mm, py, s)
            else:
                c.drawString(x * mm, py, s)
        else:
            _, x1, y, x2 = it
            c.setLineWidth(0.5)
            c.line(x1 * mm, (height - y) * mm, x2 * mm, (height - y) * mm)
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


@dataclass
class SampleDoc:
    doc_type: str
    layout: str
    expected: dict[str, Any]
    pdf: bytes
    style: PrintStyle | None = None  # None: the default style, not drawn at random


def tick_box(marked: bool) -> str:
    return "[X]" if marked else "[ ]"


def expected_fields(values: dict[str, Any]) -> dict[str, Any]:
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


def amount_text(v: dict[str, Any], key: str) -> str:
    return fmt_money(v[key]) if key in v else ""


def draw_labelled(s: Sheet, y: float, label: str, value: str, right: bool = False) -> None:
    """A label at the left and its value at x = 112 mm (or right-aligned at 192 mm)."""
    s.text(24, y, label, 9)
    if right:
        s.text(192, y, value, 9.5, False, "r")
    else:
        s.text(112, y, value, 10)
