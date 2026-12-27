"""scan(file_bytes, filename, tax_year=...) -> ScanResult: text layer or image path, then classify,
extract, check. Deterministic: the same bytes and template set always give the same result. The
templates are those of the scanning country's rule packs that serve the tax year (packs.py)."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from functools import partial
from typing import Any, NamedTuple, Self

import cv2
import numpy as np
import pypdfium2 as pdfium

from docscan.pipeline import barcodes, checkbox, imaging, ocr, textlayer
from docscan.pipeline.adapters import current_adapter
from docscan.pipeline.checks import CheckOutcome, corroborated_fields, run_checks
from docscan.pipeline.classify import UNKNOWN, Classification, classify
from docscan.pipeline.extract import ExtractResult, FieldResult, cap_unverified, extract
from docscan.pipeline.packs import templates_for
from docscan.pipeline.readtext import carries_health_data, only_words_in, read_text, withheld
from docscan.pipeline.templates import TEXT_FIELDS_ONLY, OcrHints, Template
from docscan.pipeline.upload_check import UploadRejected, inspect_upload, render_scale, sniff_kind
from docscan.pipeline.words import PageWords, Word

MAX_BYTES = 20 * 1024 * 1024
MAX_PAGES = 30
RENDER_DPI = 200
LAYOUT_TRY_WINDOW = 0.25  # also try layouts of the same type scoring within this of the best


class ScanError(ValueError):
    """Unsupported or unsafe input (not a document the pipeline can read)."""

    @classmethod
    def unsupported_type(cls) -> Self:
        return cls("unsupported file type (expected PDF, JPEG or PNG)")

    @classmethod
    def too_large(cls) -> Self:
        return cls("file larger than 20 MB")

    @classmethod
    def too_many_pages(cls) -> Self:
        return cls(f"more than {MAX_PAGES} pages")

    @classmethod
    def unreadable_pdf(cls, exc: Exception) -> Self:
        return cls(f"could not read PDF ({type(exc).__name__})")

    @classmethod
    def undecodable_image(cls) -> Self:
        return cls("could not decode image")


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
    # the same pages as PNG: filled by the scan child (pipeline.sandbox) in place of prepared_pages
    page_pngs: list[bytes] = field(default_factory=list, repr=False, compare=False)
    # barcodes read before OCR (K09, flag document.barcodes); empty when the step is off
    barcodes: list[barcodes.BarcodeResult] = field(default_factory=list)
    # every line read and the values in them (readtext.py). Kept sealed beside the page images; not
    # part of to_dict(), so it never reaches the extraction row, an event or a log
    text: dict[str, Any] | None = field(default=None, repr=False, compare=False)

    def to_dict(self) -> dict[str, Any]:
        cls = self.classification
        out: dict[str, Any] = {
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
        if self.barcodes:
            out["barcodes"] = [b.to_dict() for b in self.barcodes]
        return out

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
    raise ScanError.unsupported_type()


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


def _barcode_step(
    enabled: bool, file_bytes: bytes, images: list[np.ndarray] | None
) -> tuple[list[barcodes.BarcodeResult], dict[str, FieldResult]]:
    """K09: decode the barcodes of the raw pages (before OCR) and turn the ones the country's
    adapter knows into fields. Off, or on a file without barcodes, it returns nothing."""
    if not enabled:
        return [], {}
    try:
        pages = images if images is not None else render_pdf_pages(file_bytes)
    except Exception:  # a page that cannot be drawn is the OCR path's problem, not this step's
        return [], {}
    hits = barcodes.decode_pages(pages)
    results, parsed = barcodes.interpret(hits, current_adapter())
    fields = {
        key: FieldResult(
            key,
            f.type,
            f.value,
            f.raw,
            barcodes.BARCODE_CONFIDENCE,
            page,
            None,
            [],
            barcodes.SOURCE,
        )
        for key, (f, page) in parsed.items()
    }
    return results, fields


def _compared(
    coded: dict[str, FieldResult], printed: dict[str, FieldResult]
) -> dict[str, FieldResult]:
    """Barcode fields say whether the page prints the same value (a receipt's total and its QR
    code). The code is kept either way: it is read exactly, the print by OCR."""
    for key, f in coded.items():
        name = key.rpartition(".")[2]  # barcode.<kind>.<field>
        if name in printed:
            same = f.value == printed[name].value
            f.checks.append({"name": "printed_value", "status": "passed" if same else "failed"})
    return coded


def _quality(res: ExtractResult, outcomes: list[CheckOutcome]) -> int:
    return len(res.missing_required) * 2 + sum(1 for o in outcomes if o.status == "failed")


class _Read(NamedTuple):
    """What reading the pages of a file gave: words, the images OCR ran on (none for a text layer),
    barcodes and the fields they gave, and where the words came from (``text_layer`` or ``ocr``)."""

    pages: list[PageWords]
    prepared: list[np.ndarray]
    found: list[barcodes.BarcodeResult]
    barcode_fields: dict[str, FieldResult]
    source: str


def _check_page_count(file_bytes: bytes) -> None:
    if textlayer.page_count(file_bytes) > MAX_PAGES:
        raise ScanError.too_many_pages()


def _read_pdf(file_bytes: bytes, barcodes_enabled: bool) -> _Read:
    try:
        _check_page_count(file_bytes)
        pages = textlayer.extract_pages(file_bytes, MAX_PAGES)
        if textlayer.has_usable_text_layer(pages):
            found, barcode_fields = _barcode_step(barcodes_enabled, file_bytes, None)
            read = _Read(pages, [], found, barcode_fields, "text_layer")
        else:
            images = render_pdf_pages(file_bytes)
            found, barcode_fields = _barcode_step(barcodes_enabled, file_bytes, images)
            pages, prepared = _ocr_images(images)
            read = _Read(pages, prepared, found, barcode_fields, "ocr")
    except ScanError:
        raise
    except ocr.OcrError:
        raise
    except Exception as exc:  # corrupt or malicious PDFs surface many parser exceptions
        raise ScanError.unreadable_pdf(exc) from exc
    return read


def _read_image(file_bytes: bytes, barcodes_enabled: bool) -> _Read:
    try:
        arr = cv2.imdecode(np.frombuffer(file_bytes, np.uint8), cv2.IMREAD_COLOR)
    except cv2.error as exc:
        raise ScanError.undecodable_image() from exc
    if arr is None:
        raise ScanError.undecodable_image()
    found, barcode_fields = _barcode_step(barcodes_enabled, file_bytes, [arr])
    pages, prepared = _ocr_images([arr])
    return _Read(pages, prepared, found, barcode_fields, "ocr")


def scan(
    file_bytes: bytes,
    filename: str = "",
    templates: list[Template] | tuple[Template, ...] | None = None,
    tax_year: int | None = None,
    barcodes_enabled: bool = False,
) -> ScanResult:
    if len(file_bytes) > MAX_BYTES:
        raise ScanError.too_large()
    kind = sniff(file_bytes)
    try:
        inspect_upload(file_bytes, MAX_PAGES)
    except UploadRejected as exc:
        raise ScanError(exc.message) from exc
    tpls = list(templates if templates is not None else default_templates(tax_year))

    read = (
        _read_pdf(file_bytes, barcodes_enabled)
        if kind == "pdf"
        else _read_image(file_bytes, barcodes_enabled)
    )
    pages, prepared, found, barcode_fields, source = read

    cls = classify(tpls, pages)
    if cls.doc_type == UNKNOWN and source == "ocr":
        pages, prepared, changed = _fix_orientation(pages, prepared)
        if changed:
            cls = classify(tpls, pages)
    if cls.doc_type == UNKNOWN:
        return ScanResult(
            UNKNOWN,
            None,
            None,
            "unknown",
            source,
            len(pages),
            cls,
            fields=barcode_fields,
            prepared_pages=prepared,
            barcodes=found,
            text=_recognised_text(None, pages, {}, source),
        )

    tpl, res, outcomes = _best_layout(tpls, cls, pages, prepared, source)
    cap_unverified(res.fields, corroborated_fields(outcomes), ocr_path=source == "ocr")
    return ScanResult(
        doc_type=tpl.doc_type,
        layout=tpl.layout,
        template_version=tpl.version,
        status=_status(res, outcomes),
        source=source,
        page_count=len(pages),
        classification=cls,
        fields={**res.fields, **_compared(barcode_fields, res.fields)},
        missing_required=res.missing_required,
        checks=outcomes,
        prepared_pages=prepared,
        barcodes=found,
        text=_recognised_text(tpl, pages, res.fields, source),
    )


def scan_upload(
    file_bytes: bytes,
    filename: str = "",
    tax_year: int | None = None,
    barcodes_enabled: bool = False,
    skip_types: frozenset[str] = frozenset(),
) -> ScanResult:
    """The worker's entry point: ``scan`` with the templates of the tax year, without the document
    types this upload is not to be recognised as."""
    offered = [t for t in default_templates(tax_year) if t.doc_type not in skip_types]
    return scan(file_bytes, filename, offered, barcodes_enabled=barcodes_enabled)


def _recognised_text(
    tpl: Template | None, pages: list[PageWords], fields: dict[str, FieldResult], source: str
) -> dict[str, Any]:
    """Every line read; only the words of the fields where the template says so (a sick note);
    nothing of any other page that carries medical data."""
    if tpl is not None and tpl.recognised_text == TEXT_FIELDS_ONLY:
        found = fields.values()
        boxes = [(f.page, f.bbox) for f in found if f.page is not None and f.bbox is not None]
        return read_text(only_words_in(pages, boxes), source)
    return withheld(source) if carries_health_data(pages) else read_text(pages, source)


def _status(res: ExtractResult, outcomes: list[CheckOutcome]) -> str:
    if any(o.status == "failed" and o.on_fail == "reject" for o in outcomes):
        return "rejected"
    if res.missing_required or any(o.status == "failed" for o in outcomes):
        return "needs_review"
    return "ok"


def _best_layout(
    tpls: list[Template],
    cls: Classification,
    pages: list[PageWords],
    prepared: list[np.ndarray],
    source: str,
) -> tuple[Template, ExtractResult, list[CheckOutcome]]:
    """Extracts with each candidate layout of the class, best first, until one is clean or the
    scores fall out of ``LAYOUT_TRY_WINDOW``; the layout with the fewest problems wins."""
    by_key = {(t.doc_type, t.layout): t for t in tpls}
    reread = _make_reread(prepared) if source == "ocr" else None
    read_box = partial(_read_box, prepared) if source == "ocr" else None
    best = None
    for cand in cls.candidates(cls.doc_type):
        if best is not None and cand.score < cls.score - LAYOUT_TRY_WINDOW:
            break
        tpl = by_key[(cand.doc_type, cand.layout)]
        res = extract(tpl, pages, reread=reread, read_box=read_box)
        outcomes = run_checks(tpl, res.fields)
        q = _quality(res, outcomes)
        if best is None or q < best[0]:
            best = (q, tpl, res, outcomes)
        if q == 0:
            break
    assert best is not None
    return best[1], best[2], best[3]


def _reread_region(
    prepared: list[np.ndarray], page: int, bbox: tuple[float, float, float, float], hints: OcrHints
) -> list[Word]:
    if page >= len(prepared):
        return []
    return ocr.ocr_region(prepared[page], bbox, hints, page)


def _make_reread(prepared: list[np.ndarray]) -> partial[list[Word]]:
    return partial(_reread_region, prepared)


def _read_box(
    prepared: list[np.ndarray], page: int, label: tuple[float, float, float, float]
) -> bool | None:
    """A check box left of its label, from the pixels of a prepared page (pipeline.checkbox)."""
    return checkbox.read_box_left_of(prepared[page], label) if page < len(prepared) else None
