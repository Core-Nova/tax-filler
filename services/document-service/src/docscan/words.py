"""Common word model shared by the text-layer and OCR paths.

Coordinates are normalised to 0-1 in page space, origin top-left, so templates and bounding
boxes do not depend on resolution.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field


@dataclass(frozen=True, slots=True)
class Word:
    text: str
    conf: float  # 0-1; 1.0 for characters from a PDF text layer
    page: int  # 0-based
    x0: float
    y0: float
    x1: float
    y1: float

    @property
    def cx(self) -> float:
        return (self.x0 + self.x1) / 2

    @property
    def cy(self) -> float:
        return (self.y0 + self.y1) / 2

    @property
    def w(self) -> float:
        return self.x1 - self.x0

    @property
    def h(self) -> float:
        return self.y1 - self.y0

    @property
    def bbox(self) -> tuple[float, float, float, float]:
        return (self.x0, self.y0, self.x1, self.y1)


@dataclass(slots=True)
class PageWords:
    number: int
    words: list[Word] = field(default_factory=list)
    source: str = "text_layer"  # text_layer | ocr

    def text(self) -> str:
        return " ".join(w.text for line in group_lines(self.words) for w in line)


def union_bbox(words: Iterable[Word]) -> tuple[float, float, float, float] | None:
    ws = list(words)
    if not ws:
        return None
    return (
        round(min(w.x0 for w in ws), 5),
        round(min(w.y0 for w in ws), 5),
        round(max(w.x1 for w in ws), 5),
        round(max(w.y1 for w in ws), 5),
    )


def group_lines(words: Sequence[Word]) -> list[list[Word]]:
    """Cluster words into text lines (top to bottom, each left to right).

    A word joins the current line when its vertical centre lies within half a line height of the
    line's running centre. Deterministic: ties are broken by position, never by input order.
    """
    ordered = sorted(words, key=lambda w: (w.cy, w.x0))
    lines: list[list[Word]] = []
    centres: list[float] = []
    heights: list[float] = []
    for w in ordered:
        if lines and abs(w.cy - centres[-1]) <= 0.5 * max(w.h, heights[-1]):
            line = lines[-1]
            line.append(w)
            centres[-1] += (w.cy - centres[-1]) / len(line)
            heights[-1] = max(heights[-1], w.h)
        else:
            lines.append([w])
            centres.append(w.cy)
            heights.append(w.h)
    return [sorted(line, key=lambda w: w.x0) for line in lines]
