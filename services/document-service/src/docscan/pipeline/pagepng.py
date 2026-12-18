"""Page images as PNG, for the confirm screen and for the scan child (K24): the child encodes the
pages it prepared, so that only small PNGs, not 30 arrays of 9 MB, cross to the worker. Light on
purpose (Pillow and NumPy only): the scan child imports it."""

from __future__ import annotations

import io

import numpy as np
from PIL import Image

PAGE_MAX_SIDE = 2000


def to_png(img: Image.Image) -> bytes:
    if max(img.size) > PAGE_MAX_SIDE:
        img.thumbnail((PAGE_MAX_SIDE, PAGE_MAX_SIDE))
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=False)
    return buf.getvalue()


def array_to_png(arr: np.ndarray) -> bytes:
    return to_png(Image.fromarray(arr))
