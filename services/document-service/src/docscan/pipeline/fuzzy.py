"""Fuzzy phrase matching over word lines, tolerant of OCR noise.

Normalisation folds case, drops punctuation and folds lookalike letters with the scanner adapter
(for BG, Latin lookalikes to Cyrillic) so mixed-script OCR output compares equal. Digits are
expensive to edit, so "ал. 1" never matches "ал. 4".
"""

from __future__ import annotations

import unicodedata
from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache

from docscan.pipeline.adapters import current_adapter
from docscan.pipeline.words import Word

DIGIT_COST = 3


def normalise(text: str) -> str:
    return _normalise(text, current_adapter().fold_text)


@lru_cache(maxsize=65536)
def _normalise(text: str, fold: Callable[[str], str]) -> str:
    """Cached: every template looks for its phrases in the same words of a page."""
    t = fold(unicodedata.normalize("NFC", text).casefold())
    return "".join(ch for ch in t if ch.isalnum())


def budget(length: int, max_distance: int = 2) -> int:
    """Edits allowed for a phrase of this normalised length."""
    if length <= 4:
        return 0
    return min(max_distance, 1 if length <= 9 else 2)


def _cost(ch: str) -> int:
    return DIGIT_COST if ch.isdigit() else 1


@lru_cache(maxsize=131072)
def distance(a: str, b: str, limit: int) -> int:
    """Banded weighted Levenshtein; returns limit+1 when the distance exceeds limit."""
    inf = limit + 1
    if abs(len(a) - len(b)) > limit:
        return inf
    prev = {0: 0}
    for j in range(1, min(len(b), limit) + 1):
        prev[j] = prev[j - 1] + _cost(b[j - 1])
    for i in range(1, len(a) + 1):
        cur: dict[int, int] = {}
        best = inf
        for j in range(max(0, i - limit), min(len(b), i + limit) + 1):
            v = inf
            if j > 0 and (j - 1) in prev:
                sub = 0 if a[i - 1] == b[j - 1] else max(_cost(a[i - 1]), _cost(b[j - 1]))
                v = prev[j - 1] + sub
            if j in prev:
                v = min(v, prev[j] + _cost(a[i - 1]))
            if (j - 1) in cur:
                v = min(v, cur[j - 1] + _cost(b[j - 1]))
            v = min(v, inf)
            cur[j] = v
            best = min(best, v)
        if best > limit:
            return inf
        prev = cur
    return min(prev.get(len(b), inf), inf)


@dataclass(frozen=True)
class Match:
    words: tuple[Word, ...]
    dist: int
    line: int  # index into the line list the match was found in
    start: int  # index of the first matched word within that line
    end: int  # one past the last matched word


def find_in_lines(
    lines: list[list[Word]], phrase: str, max_distance: int = 2, slack: int = 0
) -> list[Match]:
    """All non-overlapping occurrences of ``phrase`` within single lines, in reading order.
    ``slack`` edits are allowed on top of the budget (callers that verify what they find)."""
    target = normalise(phrase)
    if not target:
        return []
    allowed = budget(len(target), max_distance) + slack
    ntok = max(1, len(phrase.split()))
    found: list[Match] = []
    for li, line in enumerate(lines):
        normed = [(i, normalise(w.text)) for i, w in enumerate(line)]
        normed = [(i, n) for i, n in normed if n]
        cands = _candidates([n for _, n in normed], target, allowed, ntok)
        for s, e, d in sorted(_pick_non_overlapping(cands)):
            ws = tuple(line[normed[k][0]] for k in range(s, e + 1))
            found.append(Match(ws, d, li, normed[s][0], normed[e][0] + 1))
    return found


def _candidates(
    tokens: list[str], target: str, allowed: int, ntok: int
) -> list[tuple[int, int, int, int]]:
    """Every token window within the edit budget as (dist, -span, start, end), best first."""
    cands: list[tuple[int, int, int, int]] = []
    for s in range(len(tokens)):
        joined = ""
        for e in range(s, min(len(tokens), s + ntok + 2)):
            joined += tokens[e]
            if len(joined) > len(target) + allowed:
                break
            if abs(len(joined) - len(target)) > allowed:
                continue
            d = distance(joined, target, allowed)
            if d <= allowed:
                cands.append((d, -(e - s), s, e))
    cands.sort()
    return cands


def _pick_non_overlapping(cands: list[tuple[int, int, int, int]]) -> list[tuple[int, int, int]]:
    used: set[int] = set()
    picked: list[tuple[int, int, int]] = []
    for d, _neg, s, e in cands:
        span = set(range(s, e + 1))
        if span & used:
            continue
        used |= span
        picked.append((s, e, d))
    return picked


def contains_phrase(lines: list[list[Word]], phrase: str, max_distance: int = 2) -> Match | None:
    matches = find_in_lines(lines, phrase, max_distance)
    return min(matches, key=lambda m: m.dist) if matches else None
