"""Q11a: reading a printed check box from the pixels (docscan.pipeline.checkbox)."""

import numpy as np
import pytest

from docscan.pipeline import checkbox, imaging
from docscan_bg.samples import PAGE_H_MM, PAGE_W_MM, Sheet, blur, render_image, render_pdf

BASELINE_MM = 40.0
LABEL_X_MM = 30.0


def _page(text: str, sigma: float = 0.0) -> np.ndarray:
    """A page with one line of text at x = 20 mm, prepared as the pipeline prepares a photo."""
    s = Sheet()
    s.text(20, BASELINE_MM, text, 10)
    img = render_image(render_pdf(s))
    if sigma:
        img = blur(img, sigma)
    gray, _ = imaging.deblur(img)
    return imaging.upscale_to_dpi(gray)[0]


def _crop(page: np.ndarray, x0_mm: float, x1_mm: float) -> np.ndarray:
    h, w = page.shape
    y0, y1 = (BASELINE_MM - 5) / PAGE_H_MM, (BASELINE_MM + 2) / PAGE_H_MM
    return page[int(y0 * h) : int(y1 * h), int(x0_mm / PAGE_W_MM * w) : int(x1_mm / PAGE_W_MM * w)]


def _label_bbox() -> tuple[float, float, float, float]:
    """Where OCR would put the words after the box (normalised)."""
    return (
        LABEL_X_MM / PAGE_W_MM,
        (BASELINE_MM - 3.2) / PAGE_H_MM,
        150 / PAGE_W_MM,
        (BASELINE_MM + 0.9) / PAGE_H_MM,
    )


@pytest.mark.parametrize(("box", "marked"), [("[ ]", False), ("[X]", True)])
@pytest.mark.parametrize("sigma", [0.0, 1.2, 1.8])
def test_box_state_reads_empty_and_marked_boxes_sharp_or_blurred(box, marked, sigma):
    page = _page(f"{box}      Работодател по основно трудово правоотношение", sigma)
    assert checkbox.box_state(_crop(page, 17, 29)) is marked
    assert checkbox.read_box_left_of(page, _label_bbox()) is marked


@pytest.mark.parametrize("text", ["НП", "ПН", "Ш", "Е Е", "1 1"])
def test_letters_with_two_stems_are_not_taken_for_a_box(text):
    page = _page(text)
    assert checkbox.box_state(_crop(page, 17, 29)) is None


def test_nothing_to_read_gives_none():
    assert checkbox.box_state(np.full((40, 80), 255, np.uint8)) is None
    assert checkbox.box_state(np.zeros((3, 3), np.uint8)) is None
    page = np.full((300, 200), 255, np.uint8)
    assert checkbox.read_box_left_of(page, (0.5, 0.5, 0.9, 0.5)) is None  # a label of no height


def test_a_bgr_page_is_read_like_a_grayscale_one():
    page = _page("[X]      Работодател по основно трудово правоотношение")
    bgr = np.dstack([page] * 3)
    assert checkbox.read_box_left_of(bgr, _label_bbox()) is True
