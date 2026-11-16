"""Words with boxes from born-digital PDFs (pdfplumber)."""

from __future__ import annotations

import io
import unicodedata

import pdfplumber

from .words import PageWords, Word

MIN_WORDS = 15
MIN_SCRIPT_RATIO = 0.9  # share of letters that are Cyrillic or Latin
MAX_GARBLED_RATIO = 0.05  # share of words with replacement chars or unmapped glyph ids


def extract_pages(pdf_bytes: bytes, max_pages: int = 30) -> list[PageWords]:
    pages: list[PageWords] = []
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for index, page in enumerate(pdf.pages[:max_pages]):
            width, height = float(page.width), float(page.height)
            words: list[Word] = []
            for raw in page.extract_words(x_tolerance=1.5, y_tolerance=2, keep_blank_chars=False):
                text = unicodedata.normalize("NFC", raw["text"]).strip()
                if not text:
                    continue
                words.append(
                    Word(
                        text=text,
                        conf=1.0,
                        page=index,
                        x0=_clamp(raw["x0"] / width),
                        y0=_clamp(raw["top"] / height),
                        x1=_clamp(raw["x1"] / width),
                        y1=_clamp(raw["bottom"] / height),
                    )
                )
            pages.append(PageWords(number=index, words=words, source="text_layer"))
    return pages


def page_count(pdf_bytes: bytes) -> int:
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        return len(pdf.pages)


def has_usable_text_layer(pages: list[PageWords]) -> bool:
    """Enough words, and the letters are mostly real Cyrillic/Latin (not a broken font map)."""
    words = [w for p in pages for w in p.words]
    if len(words) < MIN_WORDS:
        return False
    garbled = sum(1 for w in words if "�" in w.text or "(cid:" in w.text)
    if garbled / len(words) > MAX_GARBLED_RATIO:
        return False
    letters = known = 0
    for w in words:
        for ch in w.text:
            if ch.isalpha():
                letters += 1
                if _is_cyrillic(ch) or _is_latin(ch):
                    known += 1
    return letters > 0 and known / letters >= MIN_SCRIPT_RATIO


def _is_cyrillic(ch: str) -> bool:
    return "Ѐ" <= ch <= "ӿ"


def _is_latin(ch: str) -> bool:
    return ch.isascii() or "À" <= ch <= "ɏ"


def _clamp(v: float) -> float:
    return min(1.0, max(0.0, v))
