import copy
from pathlib import Path

import pytest
import yaml

from docscan.pipeline.packs import repo_packs_root
from docscan.pipeline.templates import TemplateError, load_template, load_templates, parse_template

BG_2026 = repo_packs_root() / "BG" / "2026" / "templates"

GOOD = {
    "doc_type": "demo",
    "layout": "one",
    "version": 1,
    "locale": "bg-BG",
    "languages": ["bul"],
    "classify": {
        "threshold": 0.75,
        "margin": 0.15,
        "form_number": None,
        "title_phrases": ["ЗАГЛАВИЕ"],
        "negative_phrases": [],
        "anchors": [{"text": "ЕИК", "zone": "top"}],
    },
    "fields": {
        "a": {"anchor": "Сума А", "region": "right_of", "type": "money", "required": True},
        "b": {"anchor": ["Сума Б", "Сума Бе"], "region": "below", "type": "money"},
        "c": {"anchor": "Дата", "region": "same_line", "type": "date",
              "ocr": {"psm": 7, "whitelist": "0123456789."}},
    },
    "checks": [{"name": "sum_ok", "expr": "a == b + 1", "tolerance": 0.01, "on_fail": "flag"}],
}  # fmt: skip


def mutated(**changes):
    data = copy.deepcopy(GOOD)
    for path, value in changes.items():
        node = data
        *parents, last = path.split("__")
        for p in parents:
            node = node[p]
        if value is KeyError:
            del node[last]
        else:
            node[last] = value
    return data


def problems(data) -> str:
    with pytest.raises(TemplateError) as exc:
        parse_template(data, "demo.yaml")
    return "\n".join(exc.value.problems)


def test_good_template_parses():
    t = parse_template(GOOD)
    assert t.doc_type == "demo"
    assert set(t.fields) == {"a", "b", "c"}
    assert t.fields["b"].anchors == ("Сума Б", "Сума Бе")
    assert t.fields["c"].ocr.whitelist == "0123456789."
    assert t.checks[0].expr.names == ("a", "b")


def test_shipped_example_is_valid():
    example = BG_2026 / "sb_45_1" / "generic.example.yaml"
    t = load_template(example)
    assert t.doc_type == "sb_45_1"
    assert t.fields["tax_total"].required
    assert t.fields["employee_egn"].type == "personal_id"
    assert {c.when for c in t.checks} == {"main_employer", None}


def test_shipped_templates_load_and_cover_the_supported_types():
    templates = load_templates(BG_2026)
    pairs = {(t.doc_type, t.layout) for t in templates}
    assert pairs == {
        ("sb_45_1", "label_value"),
        ("sb_45_1", "stacked_table"),
        ("sb_45_5", "standard"),
        ("smetka_izplateni_sumi", "standard"),
        ("invoice", "standard"),
        ("bank_statement", "standard"),
        ("payroll", "standard"),
        ("nra_income_statement", "standard"),
    }  # the *.example.yaml file is not loaded as a live template


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"doc_type": KeyError}, "doc_type"),
        ({"doc_type": "Bad Type"}, "doc_type"),
        ({"version": 0}, "version"),
        ({"version": "1"}, "version"),
        ({"surprise": 1}, "surprise: unknown key"),
        ({"classify__threshold": 1.5}, "classify.threshold"),
        ({"classify__margin": "x"}, "classify.margin"),
        ({"classify__title_phrases": []}, "title_phrases: must not be empty"),
        ({"classify__anchors": [{"text": "ЕИК", "zone": "left"}]}, "zone"),
        ({"classify__anchors": ["ЕИК"]}, "classify.anchors[0]"),
        ({"classify__max_edit_distance": 9}, "max_edit_distance"),
        ({"fields": {}}, "fields: required non-empty"),
        ({"fields__a__region": "diagonal"}, "fields.a.region"),
        ({"fields__a__type": "float"}, "fields.a.type"),
        ({"fields__a__pattern": "(unclosed"}, "fields.a.pattern"),
        ({"fields__a__anchor": KeyError}, "fields.a.anchor"),
        ({"fields__a__anchor": ""}, "fields.a.anchor"),
        ({"fields__a__required": "yes"}, "fields.a.required"),
        ({"fields__a__ocr": {"psm": 99}}, "fields.a.ocr.psm"),
        ({"fields__a__ocr": {"mode": 7}}, "fields.a.ocr"),
        ({"fields__a__colour": "red"}, "fields.a.colour: unknown key"),
        ({"fields__a__occurrence": 0}, "occurrence"),
        ({"fields__a__region": "grid"}, "fields.a.column: required for region grid"),
        ({"fields__a__column": "301"}, "fields.a.column: only a field with region grid"),
        ({"fields__a__region": "grid", "fields__a__column": [""]}, "fields.a.column: must be"),
        ({"fields__Bad-Key": {"anchor": "x"}}, "Bad-Key"),
        ({"checks": [{"name": "c1", "expr": "zzz == 1"}]}, "unknown field 'zzz'"),
        ({"checks": [{"name": "c1", "expr": "c == 1"}]}, "only money, year"),
        ({"checks": [{"name": "c1", "expr": "a + b"}]}, "expected a comparison"),
        ({"checks": [{"name": "c1", "expr": "__import__('os') == 1"}]}, "checks[0].expr"),
        ({"checks": [{"name": "c1", "expr": "a == b", "tolerance": -1}]}, "tolerance"),
        ({"checks": [{"name": "c1", "expr": "a == b", "on_fail": "explode"}]}, "on_fail"),
        ({"checks": [{"name": "c1", "expr": "a == b", "extra": 1}]}, "extra: unknown key"),
        ({"checks": [{"name": "c1", "expr": "a == b", "when": "a"}]}, "when: must name a check"),
        ({"checks": [{"name": "c1", "expr": "a == b", "when": "zz"}]}, "when: must name a check"),
        (
            {"checks": [{"name": "c1", "expr": "a == b"}, {"name": "c1", "expr": "a == b"}]},
            "duplicate check name",
        ),
    ],
)
def test_invalid_templates_are_rejected_with_clear_errors(changes, expected):
    assert expected in problems(mutated(**changes))


def test_all_problems_are_reported_together():
    text = problems(mutated(version=0, classify__threshold=2, fields__a__type="float"))
    assert "version" in text
    assert "threshold" in text
    assert "fields.a.type" in text


def test_non_mapping_and_bad_yaml(tmp_path: Path):
    with pytest.raises(TemplateError, match="top level must be a mapping"):
        parse_template(["x"])
    bad = tmp_path / "x" / "bad.yaml"
    bad.parent.mkdir()
    bad.write_text("a: [unclosed", encoding="utf-8")
    with pytest.raises(TemplateError, match="not valid YAML"):
        load_template(bad)


def test_duplicate_doc_type_and_layout_is_rejected(tmp_path: Path):
    for folder in ("one", "two"):
        d = tmp_path / folder
        d.mkdir()
        (d / "t.yaml").write_text(yaml.safe_dump(GOOD, allow_unicode=True), encoding="utf-8")
    with pytest.raises(TemplateError, match="duplicate"):
        load_templates(tmp_path)


def test_the_shipped_employer_certificate_templates_use_the_official_wording():
    for t in load_templates(BG_2026):
        if t.doc_type != "sb_45_1":
            continue
        assert t.fields["main_employer"].type == "checkbox"
        assert t.fields["employee_egn"].type == "personal_id"
        assert "reconciliation_done" not in t.fields
        assert "tax_withheld" not in t.fields
        assert t.fields["tax_total"].anchors == (
            "Общ размер на удържания данък за доходите от трудови правоотношения",
        )
        base = next(c for c in t.checks if c.name == "base_equals_income_minus_contributions")
        assert base.when == "main_employer"
        assert base.tolerance == 1


def test_the_payer_templates_follow_the_official_forms():
    by_type = {t.doc_type: t for t in load_templates(BG_2026)}
    cert = by_type["sb_45_5"]
    # four code-group columns x rows 1 to 4, no quarters, no expenses, no single code
    grid = {k: f for k, f in cert.fields.items() if f.region == "grid"}
    assert set(grid) == {
        "income_301", "contributions_301", "tax_301",
        "income_302_305", "contributions_302_305", "tax_302_305",
        "income_306_307", "contributions_306_307", "tax_306_307",
        "income_401_403", "tax_401_403",
    }  # fmt: skip
    assert grid["tax_401_403"].anchors == ("Авансово удържан данък по чл. 44 от ЗДДФЛ",)
    assert grid["tax_306_307"].column == ("306 и 307",)
    assert not any(
        k.startswith("amount_q") or k in ("income_code", "statutory_expenses") for k in cert.fields
    )
    assert "чл. 45, ал. 4" in cert.classify.negative_phrases
    assert "чл. 45, ал. 4" not in cert.classify.title_phrases
    slip = by_type["smetka_izplateni_sumi"]
    assert {"payment_date", "payout_iban", "self_insured", "expense_percent"}.isdisjoint(
        slip.fields
    )
    assert {"contract_number", "contract_date", "statutory_expenses", "advance_base"} <= set(
        slip.fields
    )
    rows = next(c for c in slip.checks if c.name == "taxable_equals_gross_less_expenses")
    assert rows.expr.names == ("taxable_income", "gross_amount", "statutory_expenses")
    assert rows.tolerance == 1
