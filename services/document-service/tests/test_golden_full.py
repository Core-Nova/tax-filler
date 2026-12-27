"""Integration (Q11): the full synthetic golden set, at least 30 pages per supported layout.

Deselected by default (about 7 min); run with ``uv run pytest -m golden_full``. Expected values
come from the generator's inputs. The floors below sit a little under the accuracy measured after
Q11a on 2026-12-18 (SKILL.md, "Quality targets"); they guard against regressions.
"""

import json

import pytest

from docscan.pipeline import golden
from docscan_bg.samples import ALL_CAPTURES, LAYOUTS

pytestmark = pytest.mark.golden_full

MIN_PAGES_PER_LAYOUT = 30
LAYOUT_KEYS = [f"{t}/{layout}" for t, layout in LAYOUTS]
FIRST_LAYOUTS = {  # those the strong-blur floor of Q11a was set for
    "sb_45_1/label_value",
    "sb_45_1/stacked_table",
    "sb_45_5/standard",
    "smetka_izplateni_sumi/standard",
    "nra_income_statement/standard",
    "invoice/standard",
    "bank_statement/standard",
    "payroll/standard",
}


def test_every_layout_has_at_least_30_pages(golden_full_report):
    by_layout = golden_full_report["by_layout"]
    for key in LAYOUT_KEYS:
        assert by_layout[key]["docs"] >= MIN_PAGES_PER_LAYOUT, key
    assert golden_full_report["overall"]["errors"] == 0


def test_every_layout_sees_every_capture_condition(golden_full_dir):
    manifest = json.loads((golden_full_dir / "manifest.json").read_text(encoding="utf-8"))
    for key in LAYOUT_KEYS:
        seen = {golden.variant_of(m) for m in manifest if golden.layout_of(m) == key}
        assert seen == {"pdf", "clean", *ALL_CAPTURES}, key
    styled = [m for m in manifest if m["doc_type"] != "unknown"]
    assert all("style" in m for m in styled)
    assert len({m["style"]["money"] for m in styled}) >= 4
    assert any(m["style"]["currency"] in ("EUR", "€", "евро") for m in styled)
    assert any(m["style"]["currency"] in ("лв.", "лв", "BGN") for m in styled)


def test_no_wrong_value_with_high_confidence(golden_full_report):
    assert golden_full_report["overall"]["wrong_high_confidence"] == 0, [
        n for n in golden_full_report["notes"] if "WRONG HIGH-CONF" in n
    ]
    assert golden_full_report["overall"]["false_identification"] == 0.0


def test_text_layer_pdfs_are_exact_in_every_print_style(golden_full_report):
    for t, groups in golden_full_report["by_doc_type"].items():
        assert groups["clean_pdf"]["classification_accuracy"] == 1.0, t
        if t != "unknown":
            assert groups["clean_pdf"]["field_accuracy"] >= 0.99, t


@pytest.mark.parametrize("key", LAYOUT_KEYS)
def test_layout_accuracy_does_not_regress(golden_full_report, key):
    s = golden_full_report["by_layout"][key]
    assert s["classification_accuracy"] >= 0.95, golden.format_report(golden_full_report)
    # a till prints a narrow strip on thermal paper: the hardest page of the set
    floor = 0.91 if key == "fiscal_receipt/strip" else 0.94
    assert s["field_accuracy"] >= floor, golden.format_report(golden_full_report)


def test_degraded_photos_meet_the_photo_target(golden_full_report):
    """Q11a: SKILL.md targets 92% of fields on phone photos; measured 96.8% overall and 99.1% on
    sb_45_1 (86.2% before)."""
    report = golden.format_report(golden_full_report)
    assert golden_full_report["by_group"]["degraded_image"]["field_accuracy"] >= 0.95, report
    sb_45_1 = golden_full_report["by_doc_type"]["sb_45_1"]
    assert sb_45_1["degraded_image"]["field_accuracy"] >= 0.96, report
    assert sb_45_1["clean_image"]["field_accuracy"] >= 0.97, report


def test_out_of_focus_photos_are_read(golden_full_report):
    """Q11a: blur of sigma 1.8 read 13.7% of fields before deconvolution, 84.2% after."""
    by_variant = golden_full_report["by_variant"]
    assert by_variant["blur_strong"]["classification_accuracy"] >= 0.87  # 7 of 8 pages
    # over the 47 layouts of TX06 to TX08 (74%): small tables and strips are lost first
    assert by_variant["blur_strong"]["field_accuracy"] >= 0.72
    assert by_variant["blur"]["field_accuracy"] >= 0.95


def test_out_of_focus_photos_of_the_first_layouts_are_read_as_before(golden_full_dir):
    counts = golden.Counts()
    for entry in json.loads((golden_full_dir / "manifest.json").read_text(encoding="utf-8")):
        if golden.variant_of(entry) == "blur_strong" and golden.layout_of(entry) in FIRST_LAYOUTS:
            counts.add(golden.run_one(golden_full_dir, entry)[0])
    assert counts.summary()["docs"] == len(FIRST_LAYOUTS)
    assert counts.summary()["field_accuracy"] >= 0.78
