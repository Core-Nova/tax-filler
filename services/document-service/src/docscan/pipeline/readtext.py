"""The recognised text of a document, whatever its type: lines with their boxes, and the values in
them a person may want to copy (amounts, dates, identifiers, IBANs).

This is what a photo of a form without a template still gives. Nothing here decides what a value
means: the person picks it. Deterministic, and no value ever leaves in an event or a log.
"""

from __future__ import annotations

import re
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from typing import Any

from docscan.pipeline.adapters import ScannerAdapter, current_adapter
from docscan.pipeline.fuzzy import contains_phrase
from docscan.pipeline.iban import is_valid_iban, normalise_iban
from docscan.pipeline.words import PageWords, Word, group_lines, union_bbox

FORMAT_VERSION = 1
MAX_LINES_PER_PAGE = 400
MAX_FOUND = 300
LABEL_MAX = 80
# a gap wider than this many characters separates columns: "5   600,00" is not "5 600,00"
COLUMN_GAP_CHARS = 1.5

AMOUNT, DATE, IBAN = "amount", "date", "iban"
_AMOUNT_RE = re.compile(
    r"(?<![\d.,/-])(?<!\d )-?(?:\d{1,3}(?:[ \u00a0.,]\d{3})+|\d+)[.,]\d{2}(?!\d)(?![.,/-]\d)"
)
_IBAN_RE = re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b")

Span = tuple[int, int]


@dataclass(frozen=True)
class _Line:
    page: int
    words: tuple[Word, ...]
    text: str
    starts: tuple[int, ...]  # offset of each word in ``text``

    def words_in(self, span: Span) -> list[Word]:
        return [
            w
            for w, start in zip(self.words, self.starts, strict=True)
            if start < span[1] and start + len(w.text) > span[0]
        ]


@dataclass(frozen=True)
class _Match:
    kind: str
    value: str
    span: Span


def _char_width(word: Word) -> float:
    return (word.x1 - word.x0) / max(len(word.text), 1)


def _line(page: int, words: Sequence[Word]) -> _Line:
    text, starts = "", []
    for i, word in enumerate(words):
        if i:
            before = words[i - 1]
            wide = COLUMN_GAP_CHARS * max(_char_width(before), _char_width(word))
            text += "  " if word.x0 - before.x1 > wide else " "
        starts.append(len(text))
        text += word.text
    return _Line(page, tuple(words), text, tuple(starts))


def _ibans(text: str, adapter: ScannerAdapter) -> Iterator[_Match]:
    for _name, table in adapter.iban_fold_variants:
        folded = text if table is None else text.translate(table)
        for m in _IBAN_RE.finditer(folded):
            if is_valid_iban(m.group()):
                yield _Match(IBAN, normalise_iban(m.group()), m.span())


def _dates(text: str, adapter: ScannerAdapter) -> Iterator[_Match]:
    for m in adapter.date_pattern.finditer(text):
        value, valid = adapter.parse_date(m.group())
        if valid and value is not None:
            yield _Match(DATE, value, m.span())


def _identifiers(text: str, adapter: ScannerAdapter) -> Iterator[_Match]:
    for kind, rule in adapter.identifiers.items():
        for m in rule.pattern.finditer(text):
            if rule.validate(m.group()):
                yield _Match(kind, m.group(), m.span())


def _amounts(text: str, adapter: ScannerAdapter) -> Iterator[_Match]:
    for m in _AMOUNT_RE.finditer(text):
        value = adapter.parse_number(m.group())
        if value is not None:
            yield _Match(AMOUNT, value, m.span())


def _matches(text: str, adapter: ScannerAdapter) -> list[_Match]:
    """In reading order; characters belong to the first kind that claims them, strictest first."""
    kept: list[_Match] = []
    for find in (_ibans, _dates, _identifiers, _amounts):
        for match in find(text, adapter):
            if all(match.span[1] <= k.span[0] or match.span[0] >= k.span[1] for k in kept):
                kept.append(match)
    return sorted(kept, key=lambda k: k.span)


def _label(line: _Line, match: _Match, previous_end: int, above: _Line | None) -> str:
    """The text left of the value; for a value alone in its column, the words right above it."""
    left = line.text[previous_end : match.span[0]].strip(" .:;|_-")
    if any(ch.isalpha() for ch in left):
        return left[-LABEL_MAX:]
    box = union_bbox(line.words_in(match.span))
    if above is None or box is None:
        return ""
    over = [w.text for w in above.words if w.x0 < box[2] and w.x1 > box[0]]
    text = " ".join(over).strip(" .:;|_-")
    return text[:LABEL_MAX] if any(ch.isalpha() for ch in text) else ""


def _found(lines: Sequence[_Line], adapter: ScannerAdapter) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    above: _Line | None = None
    for line in lines:
        if above is not None and above.page != line.page:
            above = None
        end = 0
        for match in _matches(line.text, adapter):
            words = line.words_in(match.span)
            box = union_bbox(words)
            out.append(
                {
                    "kind": match.kind,
                    "value": match.value,
                    "label": _label(line, match, end, above),
                    "confidence": round(min(w.conf for w in words), 3),
                    "page": line.page,
                    "bbox": list(box) if box else None,
                }
            )
            end = match.span[1]
        above = line
    return out[:MAX_FOUND]


def withheld(source: str) -> dict[str, Any]:
    """The recognised text of a page nothing may be kept of: the same shape, no line in it."""
    return {"version": FORMAT_VERSION, "source": source, "lines": [], "found": []}


def carries_health_data(pages: Sequence[PageWords], adapter: ScannerAdapter | None = None) -> bool:
    """Whether a page names itself a medical paper or has the caption of a diagnosis."""
    cues = (adapter or current_adapter()).health_cues
    lines = [line for page in pages for line in group_lines(page.words)]
    return any(contains_phrase(lines, cue) for cue in cues)


def only_words_in(
    pages: Sequence[PageWords], boxes: Sequence[tuple[int, tuple[float, float, float, float]]]
) -> list[PageWords]:
    """The pages with only the words whose centre lies in one of ``boxes`` (page number, box)."""
    kept = []
    for page in pages:
        here = [box for number, box in boxes if number == page.number]
        words = [w for w in page.words if any(_inside(w, box) for box in here)]
        kept.append(PageWords(page.number, words, page.source))
    return kept


def _inside(word: Word, box: tuple[float, float, float, float]) -> bool:
    return box[0] <= word.cx <= box[2] and box[1] <= word.cy <= box[3]


def read_text(
    pages: Sequence[PageWords], source: str, adapter: ScannerAdapter | None = None
) -> dict[str, Any]:
    """The JSON kept beside the page images and served for the confirm screen."""
    lines = [
        _line(page.number, words)
        for page in pages
        for words in group_lines(page.words)[:MAX_LINES_PER_PAGE]
    ]
    return {
        "version": FORMAT_VERSION,
        "source": source,
        "lines": [
            {
                "page": line.page,
                "text": line.text,
                "confidence": round(sum(w.conf for w in line.words) / len(line.words), 3),
                "bbox": list(union_bbox(line.words) or ()),
            }
            for line in lines
        ],
        "found": _found(lines, adapter or current_adapter()),
    }
