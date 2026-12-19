"""The exception classes that build their own message (CE11, ruff TRY003): the text is part of what
callers and logs see, so one example per family pins it, and the base type stays what it was."""

from __future__ import annotations

from importlib.metadata import EntryPoint

import pytest

from docscan.clients.malware import MalwareScanUnavailable
from docscan.clients.tokens import InvalidTokenError
from docscan.errors import NotConnectedError, UnknownColumnError
from docscan.firmretention.rules import RetentionRulesError
from docscan.firmsort.rules import RulesError
from docscan.models.envelope import CacheLimitError, EnvelopeError, KeyRingError
from docscan.pipeline.adapters import (
    AdapterError,
    DuplicateCountryError,
    UnknownCountryError,
)
from docscan.pipeline.engine import ScanError
from docscan.pipeline.expr import ExprError
from docscan.pipeline.ocr import OcrError
from docscan.pipeline.sandbox import ScanCrash, ScanSandboxError, ScanTimeout
from docscan.saft.table import SaftTableError
from docscan.services.datakeys import DataKeyError
from docscan_bg.samples import CheckDigitError, FontNotFoundError, UnknownVariantError


def test_shared_errors_keep_their_base_type_and_text() -> None:
    assert str(NotConnectedError()) == "nats not connected"
    assert isinstance(NotConnectedError(), ConnectionError)
    assert str(UnknownColumnError()) == "unknown column"
    assert isinstance(UnknownColumnError(), ValueError)


def test_client_errors() -> None:
    assert str(MalwareScanUnavailable.unreachable()) == "clamd is not reachable"
    assert str(MalwareScanUnavailable.no_verdict()) == "clamd gave no verdict"
    assert isinstance(MalwareScanUnavailable.no_verdict(), RuntimeError)
    assert str(InvalidTokenError.rejected(KeyError("x"))) == "token rejected: KeyError"


def test_envelope_errors() -> None:
    assert str(EnvelopeError.unknown_kek("k1")) == "unknown key-encryption key id k1"
    assert str(EnvelopeError.not_sealed()) == "the object is not sealed"
    assert (
        str(KeyRingError.active_not_in_setting("KEKS")) == "the active key of KEKS is not in KEKS"
    )
    assert str(KeyRingError.wrong_size("KEKS")) == "KEKS keys must be 32 bytes (AES-256)"
    assert isinstance(KeyRingError.empty(), ValueError)
    assert str(CacheLimitError()) == "a cache needs a time to live >= 0 and room for one entry"


def test_rule_file_errors() -> None:
    assert (
        str(RetentionRulesError.years_out_of_range("invoice")) == "invoice: years must be 0 to 100"
    )
    assert (
        str(RulesError.unknown_kinds("invoice", {"b", "a"})) == "invoice: unknown kinds ['a', 'b']"
    )
    assert str(RulesError.no_rules_for_country("XX")) == "no sorting rules for country 'XX'"
    assert str(RulesError.field_pattern("iban", ValueError("bad"))) == "field iban: bad"
    assert isinstance(RulesError.empty_phrase(), ValueError)


def test_saft_table_errors() -> None:
    assert str(SaftTableError.not_a_decimal("phases[0]")) == "phases[0]: not a decimal"
    assert (
        str(SaftTableError.bad_first_period("phases[1]"))
        == "phases[1]: firstPeriod must be YYYY-MM"
    )
    assert str(SaftTableError.bad_currency()) == "currency must be an ISO 4217 code"


def test_expression_errors() -> None:
    assert str(ExprError.empty()) == "empty expression"
    assert str(ExprError.missing_paren("(1")) == "'(1': missing ')'"
    assert str(ExprError.unexpected_character("1 $", 1)) == "'1 $': unexpected character '$'"
    assert str(ExprError.expected_comparison("1", None)) == (
        "'1': expected a comparison (==, <=, ...), got 'end'"
    )
    assert str(ExprError.no_value("x")) == "no value for 'x'"
    assert isinstance(ExprError.empty(), ValueError)


def test_scan_errors() -> None:
    assert str(ScanError.unsupported_type()) == "unsupported file type (expected PDF, JPEG or PNG)"
    assert str(ScanError.too_many_pages()) == "more than 30 pages"
    assert str(ScanError.unreadable_pdf(KeyError("x"))) == "could not read PDF (KeyError)"
    assert str(OcrError.tesseract_failed(b"oops")) == "tesseract failed: oops"
    assert str(OcrError.tesseract_missing("t")) == "tesseract not found (t); set TESSERACT_CMD"


def test_sandbox_errors() -> None:
    assert str(ScanTimeout.no_answer(2.5)) == "no answer within 2.5 s"
    assert isinstance(ScanTimeout.no_answer(1), ScanTimeout)
    assert str(ScanCrash.out_of_memory()) == "scan used more memory than allowed"
    assert (
        str(ScanSandboxError.child_failed("ValueError")) == "scan failed in the child (ValueError)"
    )
    assert str(ScanSandboxError.closed()) == "scan sandbox is closed"


def test_adapter_errors() -> None:
    ep = EntryPoint(name="xx", value="pkg.mod:Adapter", group="taxfiller.scanner_adapters")
    assert (
        str(AdapterError.not_an_adapter(ep))
        == "scanner adapter xx (pkg.mod:Adapter) is not a ScannerAdapter"
    )
    assert str(AdapterError.country_mismatch(ep, "YY")) == (
        "scanner adapter pkg.mod:Adapter says country 'YY', registered as 'xx'"
    )
    assert str(UnknownCountryError.for_country("ZZ", "none")) == (
        "no scanner adapter for country 'ZZ' (installed: none; "
        "entry point group 'taxfiller.scanner_adapters')"
    )
    assert str(DuplicateCountryError.for_countries("xx: a, b")) == (
        "more than one scanner adapter for a country (xx: a, b)"
    )


def test_data_key_errors() -> None:
    assert str(DataKeyError.shredded()) == "the taxpayer's data key was shredded"
    assert str(DataKeyError.object_not_opened()) == "the stored object could not be opened"


def test_sample_errors() -> None:
    assert str(UnknownVariantError("blurry")) == "unknown variant blurry"
    assert str(FontNotFoundError()) == "no Cyrillic-capable TTF font found; set DOCSCAN_FONT"
    assert str(CheckDigitError()) == "an ЛНЧ check digit always exists"
    with pytest.raises(ValueError, match="unknown variant"):
        raise UnknownVariantError("x")
