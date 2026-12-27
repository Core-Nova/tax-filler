"""K09: barcode decoding before OCR, the Bulgarian fiscal receipt QR parser, the flag. Every image
is generated here from synthetic values (made-up device and receipt numbers)."""

import io
import json

import cv2
import numpy as np
import pytest
import segno
from barcode import Code128
from barcode.writer import ImageWriter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from docscan.flags import BARCODES, CODE_DEFAULTS
from docscan.pipeline import barcodes
from docscan.pipeline import engine as pipeline
from docscan_bg.adapter import BulgarianScannerAdapter
from docscan_bg.fiscal import parse_fiscal_receipt
from docscan_bg.samples import make_document, render_image

RECEIPT = "DT123456*0001234*2026-03-14*10:25:30*24.50"
OTHER = "synthetic-payload-0001"
KEYS = {
    "barcode.fiscal_receipt.device_number": "DT123456",
    "barcode.fiscal_receipt.receipt_number": "0001234",
    "barcode.fiscal_receipt.date": "2026-03-14",
    "barcode.fiscal_receipt.time": "10:25:30",
    "barcode.fiscal_receipt.amount": "24.50",
}


def qr_gray(payload: str, scale: int = 8, border: int = 4) -> np.ndarray:
    buf = io.BytesIO()
    segno.make(payload, error="m").save(buf, kind="png", scale=scale, border=border)
    return cv2.imdecode(np.frombuffer(buf.getvalue(), np.uint8), cv2.IMREAD_GRAYSCALE)


def code128_gray(value: str) -> np.ndarray:
    buf = io.BytesIO()
    Code128(value, writer=ImageWriter()).write(buf, {"write_text": False, "module_width": 0.4})
    return cv2.imdecode(np.frombuffer(buf.getvalue(), np.uint8), cv2.IMREAD_GRAYSCALE)


def on_page(code: np.ndarray, size: tuple[int, int] = (1400, 1000)) -> np.ndarray:
    """The code in the lower right of a white page, as a photo of a receipt would have it."""
    page = np.full(size, 255, np.uint8)
    h, w = code.shape
    page[size[0] - h - 80 : size[0] - 80, size[1] - w - 80 : size[1] - 80] = code
    return page


def png(image: np.ndarray) -> bytes:
    ok, data = cv2.imencode(".png", image)
    assert ok
    return data.tobytes()


def pdf_with(image: np.ndarray, text: str | None = None) -> bytes:
    out = io.BytesIO()
    c = canvas.Canvas(out, pagesize=(595, 842))
    if text:
        c.drawString(72, 780, text)
    c.drawImage(ImageReader(io.BytesIO(png(image))), 300, 100, width=200, height=200)
    c.showPage()
    c.save()
    return out.getvalue()


def boom(*_a, **_k):
    raise RuntimeError(OTHER)


def forbidden(*_a, **_k):
    raise AssertionError("the barcode step ran")


SEEN: list[dict] = []


def fake_scan(_data, _name, **options):
    SEEN.append(options)
    return "scanned"


# ----------------------------------------------------------------------------- decoder
def hits_of(*images: np.ndarray) -> list[barcodes.BarcodeHit]:
    return barcodes.decode_pages(list(images))


def test_a_qr_code_is_decoded():
    (hit,) = hits_of(on_page(qr_gray(OTHER)))
    assert (hit.text, hit.symbology, hit.page) == (OTHER, "QRCode", 0)


def test_a_1d_barcode_is_decoded():
    (hit,) = hits_of(on_page(code128_gray("TEST0042")))
    assert (hit.text, hit.symbology) == ("TEST0042", "Code128")


@pytest.mark.parametrize("angle", [90, 180, 270])
def test_a_turned_page_is_decoded(angle):
    code = {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180, 270: cv2.ROTATE_90_COUNTERCLOCKWISE}
    page = cv2.rotate(on_page(qr_gray(OTHER)), code[angle])
    assert [h.text for h in hits_of(page)] == [OTHER]


def test_a_skewed_qr_code_is_decoded():
    page = on_page(qr_gray(OTHER))
    h, w = page.shape
    matrix = cv2.getRotationMatrix2D((w * 0.8, h * 0.85), 25, 1.0)
    skewed = cv2.warpAffine(page, matrix, (w, h), borderValue=255)
    assert [x.text for x in hits_of(skewed)] == [OTHER]


def test_a_low_resolution_code_is_decoded():
    # one pixel per module, blurred: the doubled second try finds it
    small = qr_gray(OTHER, scale=1, border=4)
    blurred = cv2.GaussianBlur(on_page(small), (3, 3), 0.6)
    assert [x.text for x in hits_of(blurred)] == [OTHER]


def test_an_inverted_code_and_a_colour_image_are_decoded():
    page = 255 - on_page(qr_gray(OTHER))
    colour = cv2.cvtColor(page, cv2.COLOR_GRAY2BGR)
    assert [x.text for x in hits_of(colour)] == [OTHER]


def test_a_page_without_a_code_gives_nothing_and_the_same_code_twice_counts_once():
    assert hits_of(np.full((600, 400), 255, np.uint8)) == []
    page = on_page(qr_gray(OTHER))
    assert len(hits_of(page, page)) == 2  # one per page
    two = np.hstack([on_page(qr_gray(OTHER)), on_page(qr_gray(OTHER))])
    assert len(hits_of(two)) == 1


def test_a_decoder_failure_gives_no_hits_and_logs_no_payload(monkeypatch, caplog):
    monkeypatch.setattr(barcodes, "_read", boom)
    assert hits_of(on_page(qr_gray(OTHER))) == []
    assert OTHER not in caplog.text


# ----------------------------------------------------------------------------- BG parser
def test_the_fiscal_receipt_payload_gives_five_fields():
    parsed = parse_fiscal_receipt(RECEIPT)
    assert parsed is not None
    assert parsed.kind == "fiscal_receipt"
    assert {f.key: f.value for f in parsed.fields} == {
        "device_number": "DT123456",
        "receipt_number": "0001234",
        "date": "2026-03-14",
        "time": "10:25:30",
        "amount": "24.50",
    }
    assert {f.key: f.type for f in parsed.fields}["amount"] == "money"


@pytest.mark.parametrize(
    ("payload", "key", "value"),
    [
        ("DT123456*0001234*14.03.2026*10:25:30*24.50", "date", "2026-03-14"),
        ("DT123456*0001234*20260314*102530*24,5", "time", "10:25:30"),
        ("DT123456*0001234*20260314*102530*24,5", "amount", "24.50"),
        ("DT123456*DT123456-ABCD-0000012*2026-03-14*10:25*3", "time", "10:25:00"),
        ("dt123456*0001234*2026-03-14*10:25:30*24.50", "device_number", "DT123456"),
    ],
)
def test_other_notations_of_the_parts_are_read(payload, key, value):
    parsed = parse_fiscal_receipt(payload)
    assert parsed is not None
    assert {f.key: f.value for f in parsed.fields}[key] == value


@pytest.mark.parametrize(
    "payload",
    [
        "",
        OTHER,
        "DT123456*0001234*2026-03-14*10:25:30",  # four parts
        "DT123456*0001234*2026-03-14*10:25:30*24.50*x",  # six parts
        "DT12*0001234*2026-03-14*10:25:30*24.50",  # device number
        "DT123456*0001234*2026-02-30*10:25:30*24.50",  # not a calendar date
        "DT123456*0001234*2026-03-14*25:61:00*24.50",  # not a time
        "DT123456*0001234*2026-03-14*10:25:30*-5.00",  # amount
        "DT123456*0001234*2026-03-14*10:25:30*1e3",
    ],
)
def test_anything_else_is_not_a_fiscal_receipt(payload):
    assert parse_fiscal_receipt(payload) is None


def test_the_adapter_reads_only_qr_symbologies_as_receipts():
    adapter = BulgarianScannerAdapter()
    assert adapter.parse_barcode(RECEIPT, "QRCode") is not None
    assert adapter.parse_barcode(RECEIPT, "Code128") is None
    assert isinstance(adapter, barcodes.BarcodeParser)


def test_interpret_keys_a_second_receipt_apart_and_keeps_raw_text_of_unknown_codes_only():
    adapter = BulgarianScannerAdapter()
    second = RECEIPT.replace("0001234", "0001235")
    hits = [
        barcodes.BarcodeHit(RECEIPT, "QRCode", 0),
        barcodes.BarcodeHit(second, "QRCode", 1),
        barcodes.BarcodeHit(OTHER, "QRCode", 1),
    ]
    results, fields = barcodes.interpret(hits, adapter)
    assert [r.to_dict() for r in results] == [
        {"kind": "fiscal_receipt", "symbology": "QRCode", "page": 0},
        {"kind": "fiscal_receipt", "symbology": "QRCode", "page": 1},
        {"kind": "unknown", "symbology": "QRCode", "page": 1, "text": OTHER},
    ]
    assert fields["barcode.fiscal_receipt.amount"][1] == 0
    assert fields["barcode.fiscal_receipt_2.receipt_number"][0].value == "0001235"
    assert fields["barcode.fiscal_receipt_2.receipt_number"][1] == 1


def test_an_adapter_without_a_parser_leaves_every_payload_raw():
    results, fields = barcodes.interpret([barcodes.BarcodeHit(RECEIPT, "QRCode", 0)], object())
    assert fields == {}
    assert results[0].kind == "unknown"
    assert results[0].text == RECEIPT


# ----------------------------------------------------------------------------- pipeline
def scan_on(data: bytes, enabled: bool = True):
    return pipeline.scan(data, "", barcodes_enabled=enabled)


def test_a_photo_with_a_receipt_qr_code_gives_barcode_fields():
    result = scan_on(png(on_page(qr_gray(RECEIPT))))
    got = {k: f for k, f in result.fields.items() if k.startswith("barcode.")}
    assert {k: f.value for k, f in got.items()} == KEYS
    assert all(f.source == "barcode" and f.confidence >= 0.95 for f in got.values())
    assert all(f.page == 0 and f.bbox is None for f in got.values())
    out = result.to_dict()
    assert {f["key"] for f in out["fields"] if f.get("source") == "barcode"} == set(KEYS)
    assert out["barcodes"] == [{"kind": "fiscal_receipt", "symbology": "QRCode", "page": 0}]
    assert RECEIPT not in json.dumps(out)  # a known payload is not kept raw


@pytest.mark.parametrize(("coded", "status"), [("same", "passed"), ("99999.99", "failed")])
def test_the_qr_code_of_a_receipt_is_compared_with_the_print(coded, status):
    doc = make_document("fiscal_receipt", "strip", 3, 0)
    page = render_image(doc.pdf)
    amount = doc.expected["amount"] if coded == "same" else coded
    code = qr_gray(f"DT123456*0001234*2026-03-14*10:25:30*{amount}", 5)
    below = np.full((code.shape[0] + 40, page.shape[1]), 255, np.uint8)
    below[20 : 20 + code.shape[0], 40 : 40 + code.shape[1]] = code
    result = scan_on(png(np.vstack([page, below])))
    assert result.doc_type == "fiscal_receipt"
    field = result.fields["barcode.fiscal_receipt.amount"]
    assert field.checks == [{"name": "printed_value", "status": status}]
    assert field.value == amount


def test_an_unknown_payload_is_kept_raw_in_the_result_only(caplog):
    result = scan_on(png(on_page(qr_gray(OTHER))))
    assert not any(k.startswith("barcode.") for k in result.fields)
    assert result.to_dict()["barcodes"] == [
        {"kind": "unknown", "symbology": "QRCode", "page": 0, "text": OTHER}
    ]
    assert OTHER not in caplog.text


def test_a_scanned_pdf_page_with_a_receipt_qr_code_is_read():
    pdf = pdf_with(on_page(qr_gray(RECEIPT), (800, 800)))  # image only: the OCR path
    result = scan_on(pdf)
    assert result.source == "ocr"
    assert result.fields["barcode.fiscal_receipt.amount"].value == "24.50"


def test_a_pdf_with_a_text_layer_and_a_code_is_read_too():
    text = "Synthetic receipt " + "word " * 80
    result = scan_on(pdf_with(qr_gray(RECEIPT), text))
    assert result.source == "text_layer"
    assert result.fields["barcode.fiscal_receipt.device_number"].value == "DT123456"
    assert result.fields["barcode.fiscal_receipt.device_number"].page == 0


def test_flag_off_means_no_barcode_step(monkeypatch):
    monkeypatch.setattr(barcodes, "decode_pages", forbidden)
    data = png(on_page(qr_gray(RECEIPT)))
    for result in (pipeline.scan(data, ""), scan_on(data, enabled=False)):
        assert not any(k.startswith("barcode.") for k in result.fields)
        assert result.barcodes == []
        assert "barcodes" not in result.to_dict()


def test_a_failing_barcode_step_does_not_fail_the_scan(monkeypatch):
    monkeypatch.setattr(barcodes, "_read", lambda _image: (_ for _ in ()).throw(ValueError("x")))
    result = scan_on(png(on_page(qr_gray(RECEIPT))))
    assert result.barcodes == []


# ----------------------------------------------------------------------------- flag, child
def test_the_flag_is_off_by_default():
    assert CODE_DEFAULTS[BARCODES] is False


def test_the_scan_child_passes_the_option_only_when_it_is_on():
    from docscan.pipeline.sandbox_child import _answer, _options

    SEEN.clear()
    assert _answer(fake_scan, b"", "", _options(2025, False)) == ("ok", "scanned")
    assert _answer(fake_scan, b"", "", _options(None, True)) == ("ok", "scanned")
    assert SEEN == [{"tax_year": 2025}, {"barcodes_enabled": True}]
