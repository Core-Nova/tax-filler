"""M05: golden cases of BG 2025 and 2026 printed to form 2001 and read back by document-service.

The print is tax-engine through the adapter's FormPrinter (libs/pdf); the read is the text layer
and the pages as scanned pictures. ``pnpm test:roundtrip`` renders first. The PDFs are not kept in
git: ``RoundTripRenderTest`` writes them to ``build/roundtrip`` (``ROUNDTRIP_DIR``). The cases are
synthetic and the render uses no clock, so the result is the same every run.
"""

from __future__ import annotations

import os
import re

import pytest
from compare import mismatches
from reader import read_scanned, read_text_layer
from rows import FIELD_ROWS, PART_IV

import conftest
from docscan import textlayer
from docscan.words import group_lines

DOC_TYPE = "form_2001_printout"
CASES_EXPECTED = 5  # RoundTripRenderTest.CASES


def test_the_render_step_ran():
    cases = conftest.rendered_cases()
    if os.environ.get("ROUNDTRIP_REQUIRED") != "1" and not cases:
        pytest.skip("not rendered: run pnpm test:roundtrip")
    assert len(cases) == CASES_EXPECTED, [c[0] for c in cases]


def test_both_tax_years_and_both_currencies_are_covered():
    metas = [c[2] for c in conftest.rendered_cases()]
    if not metas:
        pytest.skip("not rendered: run pnpm test:roundtrip")
    assert {(m["taxYear"], m["currency"]) for m in metas} == {(2025, "BGN"), (2026, "EUR")}
    kinds = {r["code"].split(".")[0] for m in metas for r in m["formRows"]}
    assert {"app1", "app3", "app4", "app10"} <= kinds


def test_the_template_reads_exactly_the_rows_listed_in_rows_py(templates):
    template = next(t for t in templates if t.doc_type == DOC_TYPE)
    assert set(template.fields) - {"tax_year", "currency", "rule_pack"} == set(FIELD_ROWS)


def test_the_text_layer_reads_back_to_the_golden_case(case, templates):
    _, pdf, meta = case
    result = read_text_layer(pdf, templates)
    assert (result.doc_type, result.layout, result.source) == (DOC_TYPE, "standard", "text_layer")
    assert result.status == "ok" and not result.missing_required
    assert mismatches(result.fields, meta) == []
    assert all(f.confidence >= 0.9 for f in result.fields.values())
    assert all(c.status == "passed" for c in result.checks)
    assert set(PART_IV) <= set(result.fields)


def test_reading_is_repeatable(case, templates):
    _, pdf, _ = case
    first = read_text_layer(pdf, templates).to_dict()
    assert read_text_layer(pdf, templates).to_dict() == first


def test_a_scan_of_the_printout_reads_back_to_the_golden_case(case, templates):
    _, pdf, meta = case
    result = read_scanned(pdf, templates)
    assert (result.doc_type, result.source) == (DOC_TYPE, "ocr")
    assert result.status == "ok" and not result.missing_required
    assert mismatches(result.fields, meta, zero_rows_optional=True) == []
    assert all(c.status == "passed" for c in result.checks)


@pytest.mark.xfail(
    strict=True,
    reason="BgFormPrinter prints every appendix of the engine's formRows, also those Part III "
    "does not list (found by M05); remove the marker when the printer follows `appendices`",
)
def test_only_the_listed_appendices_are_printed(case, templates):
    _, pdf, meta = case
    printed = set()
    for page in textlayer.extract_pages(pdf.read_bytes()):
        for line in group_lines(page.words):
            m = re.match(r"Приложение № (\d+) /", " ".join(w.text for w in line))
            if m:
                printed.add(m.group(1))
    assert printed == set(meta["appendices"])
