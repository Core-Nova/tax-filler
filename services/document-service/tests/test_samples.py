import json
import random

import cv2
import numpy as np
import pytest

from docscan_bg import identifiers as ids
from docscan_bg import samples
from docscan_bg.samples import (
    LAYOUTS,
    VARIANTS,
    fmt_money,
    generate_set,
    make_document,
    make_egn,
    make_eik,
    make_iban,
    make_variant,
    render_image,
    sets,
)


def test_synthetic_identifiers_are_valid_for_many_seeds():
    rng = random.Random(0)
    for _ in range(300):
        assert ids.is_valid_egn(make_egn(rng))
        assert ids.is_valid_eik(make_eik(rng))
        assert ids.is_bulgarian_iban(make_iban(rng))


def test_egn_sex_digit_and_century():
    from datetime import date

    rng = random.Random(1)
    male = make_egn(rng, date(1985, 6, 15), female=False)
    female = make_egn(rng, date(2003, 6, 15), female=True)
    assert int(male[8]) % 2 == 0
    assert int(female[8]) % 2 == 1
    assert ids.egn_birth_date(female) == date(2003, 6, 15)


def test_iban_uses_the_reserved_test_bank_code():
    assert make_iban(random.Random(2))[4:8] == "TEST"


def test_fmt_money_bulgarian_style():
    from decimal import Decimal

    assert fmt_money(Decimal("12345.6")) == "12 345,60"
    assert fmt_money(Decimal("0")) == "0,00"


@pytest.mark.parametrize(("doc_type", "layout"), LAYOUTS)
def test_documents_are_seeded_and_expected_values_are_consistent(doc_type, layout):
    a = make_document(doc_type, layout, 5, 0)
    b = make_document(doc_type, layout, 5, 0)
    c = make_document(doc_type, layout, 5, 1)
    assert a.pdf == b.pdf
    assert a.expected == b.expected
    assert a.expected != c.expected
    assert a.pdf.startswith(b"%PDF-")
    e = a.expected
    for key, value in e.items():
        if key.endswith("_egn"):
            assert ids.is_valid_personal_id(value)
        if key.endswith("_eik"):
            assert ids.is_valid_eik(value)
        if key == "contract_date":
            assert value[:4].isdigit()
            assert value[4] == "-"


def test_arithmetic_in_expected_values_holds():
    from decimal import Decimal

    for i in range(10):
        e = make_document("sb_45_1", "label_value", 9, i).expected
        base = Decimal(e["taxable_income"]) - Decimal(e["contributions_withheld"])
        assert Decimal(e["advance_tax"]) <= Decimal(e["taxable_income"]) * Decimal("0.10")
        if e["main_employer"]:
            assert Decimal(e["annual_tax_base"]) == base
            # row 20 differs from row 16 (10% of row 15 <= 10% of row 6) only by the cut of row 17
            assert Decimal(e["tax_total"]) <= base * Decimal("0.10") + 1
        else:
            assert "annual_tax_base" not in e
            assert e["tax_total"] == e["advance_tax"]
    for i in range(10):
        e = make_document("sb_45_5", "standard", 9, i).expected
        columns = [k.removeprefix("income_") for k in e if k.startswith("income_")]
        assert 1 <= len(columns) <= 3
        for c in columns:
            assert Decimal(e[f"tax_{c}"]) <= Decimal(e[f"income_{c}"]) * Decimal("0.10")
            assert (f"contributions_{c}" in e) == (c != "401_403")
        e = make_document("smetka_izplateni_sumi", "standard", 9, i).expected
        gross, expenses = Decimal(e["gross_amount"]), Decimal(e["statutory_expenses"])
        assert round(expenses / gross * 100) in {10, 25, 40, 60}
        assert Decimal(e["taxable_income"]) == gross - expenses
        contributions = Decimal(e.get("contributions_withheld", "0"))
        assert Decimal(e["net_amount"]) == gross - contributions - Decimal(e["tax_withheld"])


def test_names_are_obviously_fake():
    e = make_document("sb_45_1", "label_value", 3, 0).expected
    assert any(m in e["employee_name"] for m in ("Тестов", "Примеров", "Образцов", "Пробен"))


def test_variants_decode_and_differ_from_the_clean_render():
    base = render_image(make_document("sb_45_5", "standard", 1, 0).pdf)
    _, ext = make_variant(base, "clean", "k")
    assert ext == "png"
    decoded = {}
    for v in VARIANTS:
        data, _ = make_variant(base, v, "k")
        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
        assert img is not None
        decoded[v] = img
    assert decoded["clean"].shape == base.shape
    assert decoded["perspective"].shape[:2] != base.shape
    assert decoded["rot_m5_photo"].shape[:2] != base.shape
    assert not np.array_equal(decoded["blur"], base)
    # deterministic
    assert make_variant(base, "noisy_jpeg", "k") == make_variant(base, "noisy_jpeg", "k")
    assert make_variant(base, "noisy_jpeg", "k") != make_variant(base, "noisy_jpeg", "other")
    with pytest.raises(ValueError, match="unknown variant"):
        make_variant(base, "nope", "k")


def test_generate_set_writes_manifest_pdfs_images_and_expected_json(tmp_path):
    manifest = generate_set(tmp_path, count=1, seed=2, variants=("clean", "blur"), unknown_count=1)
    on_disk = json.loads((tmp_path / "manifest.json").read_text(encoding="utf-8"))
    assert on_disk == manifest
    kinds = {(m["doc_type"], m["kind"], m["variant"]) for m in manifest}
    assert ("sb_45_1", "pdf", "clean") in kinds
    assert (
        "smetka_izplateni_sumi",
        "image",
        "blur",
    ) in kinds
    assert any(m["doc_type"] == "unknown" for m in manifest)
    for m in manifest:
        assert (tmp_path / m["file"]).stat().st_size > 1000
        meta = json.loads((tmp_path / m["expected"]).read_text(encoding="utf-8"))
        assert meta["doc_type"] == m["doc_type"]
        if m["doc_type"] != "unknown":
            assert meta["fields"]


def test_cli(tmp_path, capsys):
    assert samples.main(["--out", str(tmp_path), "--count", "1", "--no-images"]) == 0
    assert "manifest.json" in capsys.readouterr().out
    assert len(list(tmp_path.glob("*.pdf"))) == len(LAYOUTS) + 4
    assert not list(tmp_path.glob("*.png"))


def test_font_lookup_can_be_overridden(monkeypatch):
    monkeypatch.setenv("DOCSCAN_FONT", "/x/font.ttf")
    assert samples.find_fonts() == ("/x/font.ttf", "/x/font.ttf")


def test_employer_certificates_cover_main_and_other_employers_and_foreigners():
    docs = [make_document("sb_45_1", "label_value", 4, i).expected for i in range(30)]
    assert {d["main_employer"] for d in docs} == {True, False}
    pids = [d["employee_egn"] for d in docs]
    assert any(ids.is_valid_lnch(p) and not ids.is_valid_egn(p) for p in pids)
    assert all(not k.startswith("_") for d in docs for k in d)


def test_payment_slips_cover_rent_and_business_rates():
    from decimal import Decimal

    rates = set()
    for i in range(40):
        e = make_document("smetka_izplateni_sumi", "standard", 4, i).expected
        rate = round(Decimal(e["statutory_expenses"]) / Decimal(e["gross_amount"]) * 100)
        rates.add(rate)
        # note 2 of the form: rows 5 and 6 are not filled for rent
        assert ("contributions_withheld" in e) == (rate != 10)
    assert rates == {10, 25, 40, 60}


# ------------------------------------------------------------------ full golden set (Q11)


@pytest.mark.parametrize("money", sorted(samples.MONEY_FORMATS))
def test_every_money_style_reads_back_as_the_same_amount(money):
    from decimal import Decimal

    from docscan.pipeline.numbers import parse_amount

    amounts = [
        Decimal("0"),
        Decimal("5"),
        Decimal("12.5"),
        Decimal("999.99"),
        Decimal("1000"),
        Decimal("12345.67"),
        Decimal("1234567.89"),
    ]
    for currency in ("", *samples.CURRENCIES):
        with samples.print_style(samples.PrintStyle(money, currency)):
            for a in [*amounts, -Decimal("2345.6")]:
                assert parse_amount(fmt_money(a)) == f"{a:.2f}", (money, currency, a)
    assert (
        fmt_money(Decimal("12345.6")) == "12 345,60"
    )  # the default style is back outside the block


@pytest.mark.parametrize("style", sorted(samples.DATE_FORMATS))
def test_every_date_style_matches_the_date_pattern(style):
    from datetime import date

    from docscan_bg.text import DATE_RE, parse_date

    with samples.print_style(samples.PrintStyle(date=style)):
        for d in (date(2025, 1, 5), date(2026, 12, 31)):
            text = samples.date_text(d)
            assert DATE_RE.search(text)
            assert parse_date(text.split()[0]) == (d.isoformat(), True)


@pytest.mark.parametrize(("doc_type", "layout"), LAYOUTS)
def test_a_print_style_changes_the_page_but_not_the_expected_values(doc_type, layout):
    plain = [make_document(doc_type, layout, 2026, i) for i in range(4)]
    styled = [make_document(doc_type, layout, 2026, i, styled=True) for i in range(4)]
    assert [d.expected for d in plain] == [d.expected for d in styled]
    assert any(p.pdf != s.pdf for p, s in zip(plain, styled, strict=True))
    for d in styled:
        assert d.style is not None
        assert d.style.currency == "" or doc_type in samples.CURRENCY_LAYOUTS
    assert all(d.style is None for d in plain)


def test_the_full_plan_gives_every_layout_30_pages_and_every_capture_once():
    plan = samples.full_set_plan()
    pages_per_layout = sum(1 + len(variants) for variants in plan.values())  # + the PDF
    assert pages_per_layout >= 30
    captures = [v for variants in plan.values() for v in variants if v != "clean"]
    assert sorted(captures) == sorted(samples.ALL_CAPTURES)
    assert len(set(samples.ALL_CAPTURES)) == len(VARIANTS) - 1 + len(samples.CAPTURES)


def test_extra_capture_conditions_decode_and_are_deterministic():
    base = render_image(make_document("invoice", "standard", 1, 0).pdf)
    shapes = {}
    for cap in samples.CAPTURES:
        data, ext = make_variant(base, cap.name, "k")
        assert ext == "jpg"
        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
        assert img is not None
        assert not np.array_equal(img, base)
        shapes[cap.name] = img.shape[:2]
    h, w = base.shape
    assert shapes["scale_70"] == (round(h * 0.7), round(w * 0.7))
    assert shapes["scale_130"] == (round(h * 1.3), round(w * 1.3))
    assert shapes["rot_m2_scan"] == base.shape
    assert make_variant(base, "phone_mix", "k") == make_variant(base, "phone_mix", "k")


def test_generate_full_set_writes_styled_documents(tmp_path, monkeypatch):
    manifest = samples.generate_full_set(tmp_path, docs=1, unknown_count=1)
    per_layout = len(manifest) // (len(LAYOUTS) + 2)
    assert per_layout == 4  # PDF, clean image and two captures
    assert {m["variant"] for m in manifest if m["kind"] == "image"} == {
        "clean", *samples.full_set_plan(1)[0]
    }  # fmt: skip
    assert all("style" in m for m in manifest if m["doc_type"] != "unknown")
    calls = []
    monkeypatch.setattr(sets, "generate_full_set", lambda out, seed: calls.append(seed) or [])
    assert samples.main(["--out", str(tmp_path), "--full"]) == 0
    assert samples.main(["--out", str(tmp_path), "--full", "--seed", "3"]) == 0
    assert calls == [samples.FULL_SEED, 3]
