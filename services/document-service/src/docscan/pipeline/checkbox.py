"""Reading a printed check box ``[ ]`` / ``[X]`` from the pixels (Q11a).

OCR reads an empty box as "1", "|1" or "(1" often enough (and a marked one sometimes as "|Х)") that
the text alone cannot say whether the box is empty. This looks at the prepared page instead, in the
strip just left of the box's label: the two bracket stems are the tallest vertical ink runs there,
each with its serifs turned inwards and not joined (which tells "[ ]" from a letter such as "П"),
and the box is marked when the middle band between them holds ink. Pure functions on numpy arrays;
no OCR, no model.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

STEM_MIN = 0.6  # a bracket stem's vertical ink run, as a share of the region's tallest run
STEM_GAP_MIN = 0.35  # the two stems are at least this far apart, in stem heights
STEM_GAP_MAX = 1.5  # ... and at most this far
SERIF_MIN = 0.05  # a serif reaches at least this far inwards, in stem heights
MARKED_MIN = 0.06  # ink share of the box's middle band from which the box is marked
EMPTY_MAX = 0.015  # ... and up to which it is empty; between the two: undecided
STRIP_WIDTH = 4.0  # the strip left of the label, in label heights
STRIP_GAP = 0.1  # ... ending this far before the label
STRIP_PAD = 0.35  # ... and reaching this far above and below it


@dataclass(frozen=True)
class _Box:
    left: int  # last column of the left stem
    right: int  # first column of the right stem
    y0: int
    y1: int


def _ink(crop: np.ndarray) -> np.ndarray:
    """Ink mask (True = ink) by Otsu's threshold over the crop."""
    _, mask = cv2.threshold(crop, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    return mask > 0


def _longest_runs(ink: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Per column: the length, first row and last row of the longest vertical ink run."""
    w = ink.shape[1]
    length = np.zeros(w, np.int32)
    top = np.zeros(w, np.int32)
    bottom = np.zeros(w, np.int32)
    for x in range(w):
        col = np.concatenate(([0], ink[:, x].astype(np.int8), [0]))
        edges = np.flatnonzero(np.diff(col))
        if edges.size == 0:
            continue
        starts, ends = edges[0::2], edges[1::2]
        i = int(np.argmax(ends - starts))
        length[x], top[x], bottom[x] = ends[i] - starts[i], starts[i], ends[i] - 1
    return length, top, bottom


def _stem_groups(is_stem: np.ndarray) -> list[tuple[int, int]]:
    """Runs of adjacent stem columns as (first, last) column."""
    groups: list[tuple[int, int]] = []
    for x in np.flatnonzero(is_stem):
        if groups and x == groups[-1][1] + 1:
            groups[-1] = (groups[-1][0], int(x))
        else:
            groups.append((int(x), int(x)))
    return groups


def _has_serifs(ink: np.ndarray, box: _Box, reach: int) -> bool:
    """Both stems carry inward serifs at top and bottom, and no row joins them across."""
    gap = box.right - box.left - 1
    if gap <= 2 * reach:
        return False
    rows = (slice(box.y0, box.y0 + max(1, reach // 2) + 1),
            slice(max(box.y0, box.y1 - reach // 2), box.y1 + 1))  # fmt: skip
    for r in rows:
        band = ink[r, box.left + 1 : box.right].any(axis=0)
        if not band[:reach].all() or not band[-reach:].all() or band.all():
            return False
    return True


def _find_box(ink: np.ndarray) -> _Box | None:
    length, top, bottom = _longest_runs(ink)
    tallest = int(length.max())
    if tallest < 6:
        return None
    groups = _stem_groups(length >= STEM_MIN * tallest)
    for ri in range(len(groups) - 1, 0, -1):  # the box nearest the label first
        right = groups[ri]
        for left in reversed(groups[:ri]):  # a mark's strokes may stand between the stems
            gap = right[0] - left[1]
            if gap > STEM_GAP_MAX * tallest:
                break
            if gap < STEM_GAP_MIN * tallest:
                continue
            cols = np.r_[left[0] : left[1] + 1, right[0] : right[1] + 1]
            box = _Box(left[1], right[0], int(top[cols].min()), int(bottom[cols].max()))
            if _has_serifs(ink, box, max(1, round(SERIF_MIN * tallest))):
                return box
    return None


def box_state(crop: np.ndarray) -> bool | None:
    """True (marked), False (empty) or None (no box found, or not clearly either) for a grayscale
    crop holding a bracketed box, possibly with other ink to its left."""
    if crop.size == 0 or min(crop.shape[:2]) < 6:
        return None
    ink = _ink(crop)
    box = _find_box(ink)
    if box is None:
        return None
    band = max(1, (box.y1 - box.y0) // 4)
    pad = max(1, (box.right - box.left) // 6)  # keep clear of the serifs
    inner = ink[box.y0 + band : box.y1 - band + 1, box.left + 1 + pad : box.right - pad]
    if inner.size == 0:
        return None
    share = float(inner.mean())
    if share >= MARKED_MIN:
        return True
    if share <= EMPTY_MAX:
        return False
    return None


def read_box_left_of(page: np.ndarray, label: tuple[float, float, float, float]) -> bool | None:
    """``box_state`` of the strip just left of a label (normalised bbox) on a prepared page."""
    gray = page if page.ndim == 2 else cv2.cvtColor(page, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape
    lx0, ly0, ly1 = label[0] * w, label[1] * h, label[3] * h
    lh = ly1 - ly0
    if lh <= 0:
        return None
    x0, x1 = max(0, int(lx0 - STRIP_WIDTH * lh)), max(0, int(lx0 - STRIP_GAP * lh))
    y0, y1 = max(0, int(ly0 - STRIP_PAD * lh)), min(h, int(np.ceil(ly1 + STRIP_PAD * lh)))
    return box_state(gray[y0:y1, x0:x1])
