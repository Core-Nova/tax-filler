"""scan(file_bytes, filename, tax_year=...) -> ScanResult: text layer or image path, then classify,
extract, check. Deterministic: the same bytes and template set always give the same result. The
templates are those of the scanning country's rule packs that serve the tax year (docscan.packs)."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

import cv2
import numpy as np
import pypdfium2 as pdfium

from . import imaging, ocr, textlayer
from .adapters import current_adapter
from .checks import CheckOutcome, corroborated_fields, run_checks
from .classify import UNKNOWN, Classification, classify
from .extract import ExtractResult, FieldResult, cap_unverified, extract
from .packs import templates_for
from .templates import OcrHints, Template
from .upload_check import UploadRejected, inspect_upload, render_scale, sniff_kind
from .words import PageWords, Word

MAX_BYTES = 20 * 1024 * 1024
MAX_PAGES = 30
RENDER_DPI = 200
LAYOUT_TRY_WINDOW = 0.25  # also try layouts of the same type scoring within this of the best


class ScanError(ValueError):
    """Unsupported or unsafe input (not a document the pipeline can read)."""


@dataclass
class ScanResult:
    doc_type: str
    layout: str | None
    template_version: int | None
    status: str  # ok | needs_review | rejected | unknown
    source: str  # text_layer | ocr
    page_count: int
    classification: Classification
    fields: dict[str, FieldResult] = field(default_factory=dict)
    missing_required: list[str] = field(default_factory=list)
    checks: list[CheckOutcome] = field(default_factory=list)
    # the straightened pages the OCR path read (field bboxes are relative to these); empty for
    # text-layer PDFs. Not part of to_dict().
    prepared_pages: list[np.ndarray] = field(default_factory=list, repr=False, compare=False)
    # the same pages as PNG: filled by the scan child (docscan.sandbox) in place of prepared_pages
    page_pngs: list[bytes] = field(default_factory=list, repr=False, compare=False)

    def to_dict(self) -> dict[str, Any]:
        cls = self.classification
        return {
            "doc_type": self.doc_type,
            "layout": self.layout,
            "template_version": self.template_version,
            "status": self.status,
            "source": self.source,
            "page_count": self.page_count,
            "classification": {
                "score": cls.score,
                "margin": cls.margin,
                "top": [
                    {"doc_type": s.doc_type, "layout": s.layout, "score": s.score}
                    for s in cls.scores[:4]
                ],
            },
            "fields": [f.to_dict() for f in self.fields.values()],
            "missing_required": self.missing_required,
            "checks": [c.to_dict() for c in self.checks],
        }

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), ensure_ascii=False, sort_keys=True, indent=2)


def default_templates(tax_year: int | None = None) -> tuple[Template, ...]:
    """The templates of the current country's packs that serve ``tax_year`` (None: the newest pack's
    year). Every pack of the country is loaded once, on the first call."""
    return templates_for(current_adapter().country, tax_year)


def sniff(data: bytes) -> str:
    kind = sniff_kind(data)
    if kind is not None:
        return "pdf" if kind == "pdf" else "image"
    raise ScanError("unsupported file type (expected PDF, JPEG or PNG)")


def render_pdf_pages(pdf_bytes: bytes, dpi: int = RENDER_DPI) -> list[np.ndarray]:
    pdf = pdfium.PdfDocument(pdf_bytes)
    try:
        out = []
        for i in range(min(len(pdf), MAX_PAGES)):
            width, height = pdf[i].get_size()
            pil = pdf[i].render(scale=render_scale(width, height, dpi)).to_pil().convert("L")
            out.append(np.asarray(pil))
        return out
    finally:
        pdf.close()


def _ocr_images(images: list[np.ndarray]) -> tuple[list[PageWords], list[np.ndarray]]:
    pages: list[PageWords] = []
    prepared: list[np.ndarray] = []
    for i, img in enumerate(images):
        prep = imaging.preprocess(img)
        pages.append(ocr.ocr_page(prep, i))
        prepared.append(prep)
    return pages, prepared


def _fix_orientation(
    pages: list[PageWords], prepared: list[np.ndarray]
) -> tuple[list[PageWords], list[np.ndarray], bool]:
    """Tesseract OSD per page; turn pages that are sideways or upside down and re-read them.
    Run only when the first pass could not identify the document (it costs an OSD call per page)."""
    changed = False
    for i, prep in enumerate(prepared):
        turn = ocr.detect_rotation(prep)
        if turn:
            rotated = np.ascontiguousarray(np.rot90(prep, k=-(turn // 90)))
            prepared[i], pages[i] = rotated, ocr.ocr_page(rotated, i)
            changed = True
    return pages, prepared, changed


def _quality(res: ExtractResult, outcomes: list[CheckOutcome]) -> int:
    return len(res.missing_required) * 2 + sum(1 for o in outcomes if o.status == "failed")


def scan(
    file_bytes: bytes,
    filename: str = "",
    templates: list[Template] | tuple[Template, ...] | None = None,
    tax_year: int | None = None,
) -> ScanResult:
    if len(file_bytes) > MAX_BYTES:
        raise ScanError("file larger than 20 MB")
    kind = sniff(file_bytes)
    try:
        inspect_upload(file_bytes, MAX_PAGES)
    except UploadRejected as exc:
        raise ScanError(exc.message) from exc
    tpls = list(templates if templates is not None else default_templates(tax_year))

    prepared: list[np.ndarray] = []
    if kind == "pdf":
        try:
            if textlayer.page_count(file_bytes) > MAX_PAGES:
                raise ScanError(f"more than {MAX_PAGES} pages")
            pages = textlayer.extract_pages(file_bytes, MAX_PAGES)
            if textlayer.has_usable_text_layer(pages):
                source = "text_layer"
            else:
                pages, prepared = _ocr_images(render_pdf_pages(file_bytes))
                source = "ocr"
        except ScanError:
            raise
        except ocr.OcrError:
            raise
        except Exception as exc:  # corrupt or malicious PDFs surface many parser exceptions
            raise ScanError(f"could not read PDF ({type(exc).__name__})") from exc
    else:
        try:
            arr = cv2.imdecode(np.frombuffer(file_bytes, np.uint8), cv2.IMREAD_COLOR)
        except cv2.error as exc:
            raise ScanError("could not decode image") from exc
        if arr is None:
            raise ScanError("could not decode image")
        pages, prepared = _ocr_images([arr])
        source = "ocr"

    cls = classify(tpls, pages)
    if cls.doc_type == UNKNOWN and source == "ocr":
        pages, prepared, changed = _fix_orientation(pages, prepared)
        if changed:
            cls = classify(tpls, pages)
    if cls.doc_type == UNKNOWN:
        return ScanResult(
            UNKNOWN, None, None, "unknown", source, len(pages), cls, prepared_pages=prepared
        )

    by_key = {(t.doc_type, t.layout): t for t in tpls}
    reread = _make_reread(prepared) if source == "ocr" else None
    best = None
    for cand in cls.candidates(cls.doc_type):
        if best is not None and cand.score < cls.score - LAYOUT_TRY_WINDOW:
            break
        tpl = by_key[(cand.doc_type, cand.layout)]
        res = extract(tpl, pages, reread=reread)
        outcomes = run_checks(tpl, res.fields)
        q = _quality(res, outcomes)
        if best is None or q < best[0]:
            best = (q, tpl, res, outcomes)
        if q == 0:
            break
    assert best is not None
    _, tpl, res, outcomes = best
    cap_unverified(res.fields, corroborated_fields(outcomes), ocr_path=source == "ocr")

    if any(o.status == "failed" and o.on_fail == "reject" for o in outcomes):
        status = "rejected"
    elif res.missing_required or any(o.status == "failed" for o in outcomes):
        status = "needs_review"
    else:
        status = "ok"
    return ScanResult(
        doc_type=tpl.doc_type,
        layout=tpl.layout,
        template_version=tpl.version,
        status=status,
        source=source,
        page_count=len(pages),
        classification=cls,
        fields=res.fields,
        missing_required=res.missing_required,
        checks=outcomes,
        prepared_pages=prepared,
    )


def _make_reread(prepared: list[np.ndarray]):
    def reread(page: int, bbox: tuple[float, float, float, float], hints: OcrHints) -> list[Word]:
        if page >= len(prepared):
            return []
        return ocr.ocr_region(prepared[page], bbox, hints, page)

    return reread
