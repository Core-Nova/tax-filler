"""The L15 accuracy tool: scoring and report shape (no OCR; a text-layer PDF page)."""

import json

from docscan.tools import accuracy
from docscan_bg.samples import generate_set


def test_report_over_a_small_text_layer_set(tmp_path):
    generate_set(tmp_path, count=1, seed=5, variants=(), unknown_count=1, images=False)
    report = accuracy.evaluate(tmp_path, workers=2)
    assert report["overall"]["classification_accuracy"] == 1.0
    assert report["overall"]["field_accuracy"] >= 0.99
    assert report["overall"]["wrong_high_confidence"] == 0
    assert "sb_45_1" in report["by_doc_type"]
    md = accuracy.to_markdown(report)
    assert "By document type" in md
    json.dumps(report)
