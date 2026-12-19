"""The NRA income statement template (K18): recognition, fields, checks, wrong documents, bad scans.

Every statement is generated here (made-up people and companies, generated identifiers and
amounts); no real NRA printout is used or kept."""

import random
from datetime import date
from decimal import Decimal

import pytest

from docscan.pipeline import engine as pipeline
from docscan.pipeline import textlayer
from docscan.pipeline.classify import UNKNOWN, classify, score_template
from docscan.pipeline.engine import scan
from docscan.pipeline.packs import templates_for
from docscan_bg.samples import (
    NRA_MAX_ROWS,
    make_document,
    make_egn,
    make_eik,
    make_nra_statement,
    make_person,
    make_unknown,
    make_variant,
    render_image,
)

DOC = "nra_income_statement"
TEMPLATES = templates_for("BG", 2026)
COLUMNS = ("payer_name", "payer_eik", "income_code", "amount", "contributions", "tax_withheld")


def statement(
    rows: list[tuple[str, str, Decimal, Decimal, Decimal]], year: str = "2025", bad_eik_row: int = 0
):
    """rows: (payer name, code, amount, contributions, tax)."""
    rng = random.Random(len(rows) + int(year))
    name, female = make_person(rng)
    v = {
        "person_name": name,
        "person_egn": make_egn(rng, female=female),
        "tax_year": year,
        "statement_date": date(int(year) + 1, 3, 20),
    }
    for n, (payer, code, amount, contributions, tax) in enumerate(rows, start=1):
        eik = make_eik(rng)
        if n == bad_eik_row:  # one digit changed: the checksum no longer holds
            eik = eik[:-1] + str((int(eik[-1]) + 1) % 10)
        v |= {
            f"row_{n}_payer_name": payer,
            f"row_{n}_payer_eik": eik,
            f"row_{n}_income_code": code,
            f"row_{n}_amount": amount,
            f"row_{n}_contributions": contributions,
            f"row_{n}_tax_withheld": tax,
        }
    return make_nra_statement(v)


GOOD_ROWS = [
    ("Тестов Работодател ЕООД", "101", Decimal("24000.00"), Decimal("3307.20"), Decimal("2069.28")),
    ("Фиктивен Клиент ООД", "307", Decimal("3000.00"), Decimal("0.00"), Decimal("300.00")),
]


def test_the_template_is_in_the_pack_and_serves_2025_and_2026():
    for year in (2025, 2026):
        t = next(t for t in templates_for("BG", year) if t.doc_type == DOC)
        assert t.layout == "standard"
        assert t.valid_years == (2025, 2026)
        assert not t.any_year


@pytest.mark.parametrize("i", range(5))
def test_the_statement_is_recognised_and_read_field_by_field(i):
    doc = make_document(DOC, "standard", 7, i)
    result = scan(doc.pdf, "", tax_year=2026)
    assert (result.doc_type, result.layout) == (DOC, "standard")
    assert result.status == "ok"
    assert not result.missing_required
    for key, value in doc.expected.items():
        assert result.fields[key].value == value, key
        assert result.fields[key].confidence >= 0.9, key
    assert not [k for k in result.fields if k not in doc.expected]  # nothing read from empty rows
    assert all(c.status in ("passed", "skipped") for c in result.checks)
    assert any(c.status == "passed" for c in result.checks)


def test_every_column_of_every_row_is_read_up_to_the_row_limit():
    rows = [(f"Платец {n} ЕООД", "101", Decimal(1000 * n), Decimal("0.00"), Decimal(10 * n))
            for n in range(1, NRA_MAX_ROWS + 1)]  # fmt: skip
    doc = statement(rows)
    result = scan(doc.pdf, "", tax_year=2025)
    assert result.doc_type == DOC
    for n in range(1, NRA_MAX_ROWS + 1):
        for column in COLUMNS:
            assert result.fields[f"row_{n}_{column}"].value == doc.expected[f"row_{n}_{column}"]


def test_a_ninth_row_is_not_read():
    """The template reads eight rows; the confirm screen shows what was read, the rest is typed."""
    rows = [("Платец ЕООД", "101", Decimal(1000 + n), Decimal("0.00"), Decimal("10.00"))
            for n in range(1, 10)]  # fmt: skip
    values = statement(rows).expected
    assert "row_9_amount" in values  # printed on the page
    # the page stops at the limit, as the generator does: row 9 never reaches it
    result = scan(statement(rows).pdf, "", tax_year=2025)
    assert "row_9_amount" not in result.fields


def test_the_checks_pass_on_a_consistent_statement_and_flag_an_impossible_row():
    ok = scan(statement(GOOD_ROWS).pdf, "", tax_year=2025)
    assert {c.name: c.status for c in ok.checks}["row_1_tax_within_ten_percent"] == "passed"
    assert {c.name: c.status for c in ok.checks}["row_3_tax_within_ten_percent"] == "skipped"
    bad_rows = [
        GOOD_ROWS[0],
        ("Фиктивен Клиент ООД", "307", Decimal("3000.00"), Decimal("0.00"), Decimal("900.00")),
    ]
    bad = scan(statement(bad_rows).pdf, "", tax_year=2025)
    failed = [c.name for c in bad.checks if c.status == "failed"]
    assert failed == ["row_2_tax_within_ten_percent"]
    assert (
        bad.fields["row_2_tax_withheld"].confidence
        < 0.9
        <= bad.fields["row_1_tax_withheld"].confidence
    )
    over = [("Платец ЕООД", "101", Decimal("100.00"), Decimal("250.00"), Decimal("0.00"))]
    result = scan(statement(over).pdf, "", tax_year=2025)
    assert [c.name for c in result.checks if c.status == "failed"] == [
        "row_1_contributions_within_income"
    ]


def test_an_unknown_income_code_is_not_read_as_a_value():
    rows = [("Платец ЕООД", "999", Decimal("1000.00"), Decimal("0.00"), Decimal("100.00"))]
    result = scan(statement(rows).pdf, "", tax_year=2025)
    assert "row_1_income_code" not in result.fields
    assert "row_1_income_code" in result.missing_required
    assert result.status != "ok"


def test_a_payer_eik_with_a_broken_checksum_is_not_accepted_with_confidence():
    result = scan(statement(GOOD_ROWS, bad_eik_row=2).pdf, "", tax_year=2025)
    assert result.doc_type == DOC
    assert result.fields["row_1_payer_eik"].confidence >= 0.9
    bad = result.fields.get("row_2_payer_eik")
    assert bad is None or bad.confidence < 0.9


@pytest.mark.parametrize(
    ("doc_type", "layout"),
    [
        ("sb_45_1", "label_value"),
        ("sb_45_1", "stacked_table"),
        ("sb_45_5", "standard"),
        ("smetka_izplateni_sumi", "standard"),
        ("invoice", "standard"),
        ("bank_statement", "standard"),
        ("payroll", "standard"),
    ],
)
def test_other_documents_are_not_taken_for_the_statement_and_it_is_not_taken_for_them(
    doc_type, layout
):
    other = classify(TEMPLATES, textlayer.extract_pages(make_document(doc_type, layout, 4, 0).pdf))
    assert (other.doc_type, other.layout) == (doc_type, layout)
    mine = classify(TEMPLATES, textlayer.extract_pages(make_document(DOC, "standard", 4, 0).pdf))
    assert mine.doc_type == DOC
    assert mine.margin >= 0.15
    template = next(t for t in TEMPLATES if t.doc_type == DOC)

    assert (
        score_template(
            template, textlayer.extract_pages(make_document(doc_type, layout, 4, 0).pdf)
        ).score
        < 0.5
    )


@pytest.mark.parametrize("kind", ["prose", "rental"])
def test_unrelated_text_is_unknown(kind):
    result = scan(make_unknown(kind, 2, 0).pdf, "", tax_year=2025)
    assert result.doc_type == UNKNOWN


def test_a_photo_of_the_statement_is_read_without_a_confident_wrong_value():
    doc = make_document(DOC, "standard", 5, 1)
    base = render_image(doc.pdf)
    for variant in ("clean", "rot_m5_photo", "shadow"):
        data, _ = make_variant(base, variant, f"nra:{variant}")
        result = scan(data, "", tax_year=2026)
        assert result.source == "ocr", variant
        assert result.doc_type == DOC, variant
        for key, f in result.fields.items():
            if f.confidence >= 0.9:
                assert f.value == doc.expected[key], (variant, key)
        right = sum(
            1 for k, v in doc.expected.items() if k in result.fields and result.fields[k].value == v
        )
        assert right >= 0.7 * len(doc.expected), variant


def test_a_very_poor_scan_is_not_confidently_wrong():
    doc = make_document(DOC, "standard", 5, 2)
    base = render_image(doc.pdf, dpi=60)  # low resolution
    data, _ = make_variant(base, "blur", "nra:poor")
    try:
        result = scan(data, "", tax_year=2026)
    except pipeline.ScanError:
        return  # refused as unreadable: acceptable
    assert result.doc_type in (DOC, UNKNOWN)
    for key, f in result.fields.items():
        if f.confidence >= 0.9:
            assert f.value == doc.expected.get(key), key
    if result.doc_type == DOC:
        assert result.status in ("ok", "needs_review")
