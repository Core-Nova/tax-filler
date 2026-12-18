"""Integration (Q11): the full synthetic golden set, at least 30 pages per supported layout.

Deselected by default (about 1.5 min); run with ``uv run pytest -m golden_full``. Expected values
come from the generator's inputs. The floors below sit under the accuracy measured on 2026-12-18
(SKILL.md, "Quality targets"); they guard against regressions, they are not the launch targets.
"""

import json

import pytest

from docscan import golden
from docscan_bg.samples import ALL_CAPTURES, LAYOUTS

pytestmark = pytest.mark.golden_full

MIN_PAGES_PER_LAYOUT = 30
LAYOUT_KEYS = [f"{t}/{layout}" for t, layout in LAYOUTS]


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
    assert s["classification_accuracy"] >= 0.93, golden.format_report(golden_full_report)
    assert s["field_accuracy"] >= 0.88, golden.format_report(golden_full_report)
