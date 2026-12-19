"""Integration: generate a held-out synthetic set (seed 42), scan everything, check the targets."""

import json

from docscan.pipeline import golden
from docscan_bg.samples import generate_set


def test_set_has_every_group_and_type(golden_report):
    assert set(golden_report["by_group"]) == {"clean_pdf", "clean_image", "degraded_image"}
    assert set(golden_report["by_doc_type"]) == {
        "sb_45_1", "sb_45_5", "smetka_izplateni_sumi", "invoice", "bank_statement", "payroll",
        "nra_income_statement",
        "unknown",
    }  # fmt: skip
    assert golden_report["overall"]["errors"] == 0


def test_classification_is_perfect_on_clean_text_layer_pdfs(golden_report):
    clean = golden_report["by_group"]["clean_pdf"]
    assert clean["classification_accuracy"] == 1.0
    for groups in golden_report["by_doc_type"].values():
        assert groups["clean_pdf"]["classification_accuracy"] == 1.0


def test_classification_on_degraded_images(golden_report):
    degraded = golden_report["by_group"]["degraded_image"]
    assert degraded["classification_accuracy"] >= 0.95
    assert golden_report["by_group"]["clean_image"]["classification_accuracy"] >= 0.95


def test_field_accuracy_on_text_layer_pdfs(golden_report):
    assert golden_report["by_group"]["clean_pdf"]["field_accuracy"] >= 0.99
    for t, groups in golden_report["by_doc_type"].items():
        if t != "unknown":
            assert groups["clean_pdf"]["field_accuracy"] >= 0.99, t


def test_field_accuracy_on_images_is_reasonable(golden_report):
    # SKILL.md targets >= 92% on phone photos; synthetic photos are easier than real ones
    assert golden_report["by_group"]["degraded_image"]["field_accuracy"] >= 0.92
    assert golden_report["by_group"]["clean_image"]["field_accuracy"] >= 0.92


def test_no_wrong_value_with_high_confidence(golden_report):
    assert golden_report["overall"]["wrong_high_confidence"] == 0, [
        n for n in golden_report["notes"] if "WRONG HIGH-CONF" in n
    ]
    assert golden_report["overall"]["high_confidence_fields"] > 100  # the metric is not vacuous


def test_unknown_documents_are_classified_unknown_everywhere(golden_report):
    for group, s in golden_report["by_doc_type"]["unknown"].items():
        assert s["classification_accuracy"] == 1.0, group
    assert golden_report["overall"]["false_identification"] == 0.0


def test_report_formatting(golden_report):
    out = golden.format_report(golden_report)
    assert "WRONG VALUE WITH HIGH CONFIDENCE: 0" in out
    assert "degraded_image" in out
    assert "sb_45_5" in out
    assert "classification 100.0%" in out


def test_cli_text_and_json(tmp_path, capsys):
    generate_set(tmp_path, count=1, seed=3, variants=("clean",), unknown_count=1)
    assert golden.main(["--dir", str(tmp_path), "--workers", "8"]) == 0
    assert "overall:" in capsys.readouterr().out
    assert golden.main(["--dir", str(tmp_path), "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["overall"]["docs"] >= 12


def test_group_and_scoring_helpers():
    assert golden.group_of({"kind": "pdf", "variant": "clean"}) == "clean_pdf"
    assert golden.group_of({"kind": "image", "variant": "clean"}) == "clean_image"
    assert golden.group_of({"kind": "image", "variant": "blur"}) == "degraded_image"
    c = golden.score_one(None, {"a": "1"}, "x")
    assert c.errors == 1
    assert c.fields_expected == 1
