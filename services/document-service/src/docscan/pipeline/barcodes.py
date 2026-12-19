"""Barcode decoding (K09): 1D barcodes, QR, DataMatrix, PDF417 and Aztec in page images, read
locally with zxing-cpp (no network, no model, deterministic).

The step runs on the raw page images before OCR and only when the flag ``document.barcodes`` is
on (the worker reads it through the flag client and passes ``barcodes=True`` to ``pipeline.scan``).
A payload that the country's adapter recognises becomes candidate fields (confidence
``BARCODE_CONFIDENCE``, source ``barcode``); any other payload is kept as raw text in the
extraction result only. A payload is never logged: decoding failures log nothing but the exception
type.

The core knows no country format: it asks the adapter's optional ``parse_barcode`` (the
``BarcodeParser`` protocol below; an adapter without it just yields raw barcodes).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Protocol, TypeGuard, runtime_checkable

import cv2
import numpy as np
import zxingcpp

log = logging.getLogger(__name__)

SOURCE = "barcode"
BARCODE_CONFIDENCE = 0.99  # a decoded, error-corrected payload; below 1.0 as it can be forged
MAX_PER_PAGE = 20
MAX_PAYLOAD_CHARS = 4096
UNKNOWN_KIND = "unknown"
_UPSCALE = 2.0  # a second try on a doubled copy finds codes drawn with a module under 2 pixels
_MAX_SIDE = 6000  # the doubled copy is not made past this size


@dataclass(frozen=True)
class BarcodeField:
    """One field a country parser read from a payload (key without the ``barcode.`` prefix)."""

    key: str
    type: str  # a field type of the scanner: text, money, date
    value: str
    raw: str


@dataclass(frozen=True)
class ParsedBarcode:
    kind: str  # e.g. "fiscal_receipt"
    fields: tuple[BarcodeField, ...]


@runtime_checkable
class BarcodeParser(Protocol):
    """Optional part of a ScannerAdapter: the country's barcode formats."""

    def parse_barcode(self, payload: str, symbology: str) -> ParsedBarcode | None:
        """The fields of a known payload format, or None (never raises on odd input)."""
        ...


@dataclass(frozen=True)
class BarcodeHit:
    text: str
    symbology: str  # QRCode, EAN13, Code128, DataMatrix, ...
    page: int


@dataclass
class BarcodeResult:
    """One barcode of the extraction result. ``text`` is set only for a payload no parser knew."""

    kind: str
    symbology: str
    page: int
    text: str | None = None

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {"kind": self.kind, "symbology": self.symbology, "page": self.page}
        if self.text is not None:
            out["text"] = self.text
        return out


def _gray(image: np.ndarray) -> np.ndarray:
    if image.ndim == 3:
        return cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    return image


def _read(image: np.ndarray) -> list[Any]:
    return zxingcpp.read_barcodes(image, try_rotate=True, try_downscale=True, try_invert=True)


def _decode_image(image: np.ndarray, page: int) -> list[BarcodeHit]:
    gray = _gray(image)
    found = _read(gray)
    height, width = gray.shape[:2]
    if not found and max(height, width) * _UPSCALE <= _MAX_SIDE:
        big = cv2.resize(gray, None, fx=_UPSCALE, fy=_UPSCALE, interpolation=cv2.INTER_CUBIC)
        found = _read(big)
    hits: list[BarcodeHit] = []
    for item in found[:MAX_PER_PAGE]:
        text = item.text
        if text and len(text) <= MAX_PAYLOAD_CHARS:
            hits.append(BarcodeHit(text, item.format.name, page))
    return hits


def decode_pages(images: list[np.ndarray]) -> list[BarcodeHit]:
    """Every distinct barcode of the pages, in reading order of the pages. Never raises: an image
    the decoder cannot handle gives no hits (the scan goes on without the step)."""
    hits: list[BarcodeHit] = []
    seen: set[tuple[int, str]] = set()
    for page, image in enumerate(images):
        try:
            found = _decode_image(image, page)
        except Exception as exc:  # the decoder is native code; its failure must not fail a scan
            extra = {"page": page, "error": type(exc).__name__}
            log.warning("barcode decoding failed", extra=extra)
            continue
        for hit in found:
            if (page, hit.text) not in seen:
                seen.add((page, hit.text))
                hits.append(hit)
    return hits


def interpret(
    hits: list[BarcodeHit], parser: object
) -> tuple[list[BarcodeResult], dict[str, tuple[BarcodeField, int]]]:
    """Results for every hit, and the fields of the known ones keyed ``barcode.<kind>.<key>``
    (a second barcode of one kind is ``<kind>_2``, and so on)."""
    results: list[BarcodeResult] = []
    fields: dict[str, tuple[BarcodeField, int]] = {}
    counts: dict[str, int] = {}
    for hit in hits:
        parsed = parser.parse_barcode(hit.text, hit.symbology) if _can_parse(parser) else None
        if parsed is None:
            results.append(BarcodeResult(UNKNOWN_KIND, hit.symbology, hit.page, hit.text))
            continue
        counts[parsed.kind] = counts.get(parsed.kind, 0) + 1
        label = parsed.kind if counts[parsed.kind] == 1 else f"{parsed.kind}_{counts[parsed.kind]}"
        results.append(BarcodeResult(parsed.kind, hit.symbology, hit.page))
        for f in parsed.fields:
            fields[f"barcode.{label}.{f.key}"] = (f, hit.page)
    return results, fields


def _can_parse(parser: object) -> TypeGuard[BarcodeParser]:
    return isinstance(parser, BarcodeParser)
