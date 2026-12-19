"""CY13: the templates live in the rule packs (tax-engine's rulepacks/<CC>/<YYYY>/templates), each
with the tax years its layout serves; a scan uses its country's templates that serve the case's
year."""

from __future__ import annotations

import copy
from pathlib import Path

import pytest
import yaml

from docscan.pipeline import engine as pipeline
from docscan.pipeline import packs
from docscan.pipeline.adapters import use_adapter
from docscan.pipeline.packs import (
    PACKS_ENV,
    pack_template_dirs,
    pack_template_files,
    packs_root,
    repo_packs_root,
    templates_for,
)
from docscan.pipeline.templates import TemplateError, parse_template
from docscan.services.documents import template_set_version
from docscan_bg import BulgarianScannerAdapter
from docscan_bg.samples import make_document

from .test_templates import GOOD

SHIPPED = {
    ("bank_statement", "standard"),
    ("invoice", "standard"),
    ("payroll", "standard"),
    ("sb_45_1", "label_value"),
    ("sb_45_1", "stacked_table"),
    ("sb_45_5", "standard"),
    ("smetka_izplateni_sumi", "standard"),
    ("nra_income_statement", "standard"),
}


def write(root: Path, country: str, year: int, layout: str, **extra) -> Path:
    data = copy.deepcopy(GOOD) | {"layout": layout} | extra
    path = root / country / str(year) / "templates" / data["doc_type"] / f"{layout}.yaml"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(data, allow_unicode=True), encoding="utf-8")
    return path


def keys(templates) -> set[tuple[str, str, int]]:
    return {(t.doc_type, t.layout, t.pack_year) for t in templates}


def test_the_repository_packs_are_found_relative_to_the_service(monkeypatch):
    monkeypatch.delenv(PACKS_ENV, raising=False)
    root = packs_root()
    assert root == repo_packs_root()
    assert root.parts[-5:] == ("tax-engine", "src", "main", "resources", "rulepacks")
    assert (root / "BG" / "2026" / "pack.yaml").is_file()
    assert [p.year for p in pack_template_dirs("BG")] == [2026]


def test_the_packs_root_can_be_configured(monkeypatch, tmp_path: Path):
    monkeypatch.setenv(PACKS_ENV, str(tmp_path))
    assert packs_root() == tmp_path
    assert templates_for("BG", 2026) == ()


def test_every_shipped_template_names_its_years_and_bg_2026_is_unchanged():
    templates = templates_for("BG", 2026)
    assert {(t.doc_type, t.layout) for t in templates} == SHIPPED
    for t in templates:
        assert t.pack_year == 2026, t.source
        assert t.any_year or 2026 in t.valid_years, t.source
    raw = [
        yaml.safe_load(p.read_text(encoding="utf-8"))
        for p in (repo_packs_root() / "BG" / "2026" / "templates").glob("*/*.yaml")
    ]
    assert all("validYears" in r for r in raw), "every shipped template says which years it serves"
    assert {(t.doc_type, t.layout) for t in pipeline.default_templates(2026)} == SHIPPED
    assert pipeline.default_templates() == templates  # no year: the newest pack's year


def test_the_tax_year_picks_the_templates_that_serve_it():
    # the NRA forms list their years (2025 and 2026); invoice, bank statement and payroll are `any`
    for year in (2025, 2026):
        assert {(t.doc_type, t.layout) for t in templates_for("BG", year)} == SHIPPED
    firm = {t.doc_type for t in templates_for("BG", 2026) if t.any_year}
    assert firm == {"invoice", "bank_statement", "payroll"}


@pytest.mark.parametrize("doc_type", ["invoice", "bank_statement"])
def test_a_2025_case_still_reads_an_invoice_and_a_bank_statement(doc_type):
    """Late 2025 returns (CY20): a year-independent document is read whatever the case's year."""
    doc = make_document(doc_type, "standard", 3, 0)
    result = pipeline.scan(doc.pdf, "", tax_year=2025)
    assert result.doc_type == doc_type
    assert result.fields


def test_any_year_templates_serve_every_year_and_do_not_stop_the_fallback(tmp_path: Path):
    write(tmp_path, "XT", 2030, "dated", validYears=[2030])
    both = {("demo", "dated", 2030), ("demo", "free", 2030)}
    write(tmp_path, "XT", 2030, "free", validYears="any")
    assert keys(templates_for("XT", 2030, tmp_path)) == both
    # 1999 has no dated layout: read as the newest pack's year, with the `any` layout as well
    assert keys(templates_for("XT", 1999, tmp_path)) == both
    write(tmp_path / "b", "XT", 2030, "free", validYears="any")
    write(tmp_path / "b", "XT", 2031, "free", validYears="any")
    assert keys(templates_for("XT", 2030, tmp_path / "b")) == {("demo", "free", 2030)}
    assert keys(templates_for("XT", 2040, tmp_path / "b")) == {("demo", "free", 2031)}


def test_a_year_no_template_serves_falls_back_to_the_newest_pack(tmp_path: Path):
    write(tmp_path, "XT", 2030, "old")
    write(tmp_path, "XT", 2031, "new")
    assert keys(templates_for("XT", 2031, tmp_path)) == {("demo", "new", 2031)}
    assert keys(templates_for("XT", 2030, tmp_path)) == {("demo", "old", 2030)}
    assert keys(templates_for("XT", 1999, tmp_path)) == {("demo", "new", 2031)}
    assert keys(templates_for("XT", None, tmp_path)) == {("demo", "new", 2031)}
    assert templates_for("ZZ", 2031, tmp_path) == ()


def test_the_pack_of_the_year_wins_then_the_newest(tmp_path: Path):
    write(tmp_path, "XT", 2030, "same", validYears=[2030])
    write(tmp_path, "XT", 2031, "same", validYears=[2029, 2030, 2031])
    write(tmp_path, "XT", 2032, "same", validYears=[2029, 2032])
    assert keys(templates_for("XT", 2030, tmp_path)) == {("demo", "same", 2030)}
    assert keys(templates_for("XT", 2031, tmp_path)) == {("demo", "same", 2031)}
    assert keys(templates_for("XT", 2029, tmp_path)) == {("demo", "same", 2032)}


def test_a_template_without_valid_years_serves_its_pack_year(tmp_path: Path):
    write(tmp_path, "XT", 2030, "plain")
    (t,) = templates_for("XT", 2030, tmp_path)
    assert t.valid_years == (2030,)


def test_valid_years_are_checked():
    assert parse_template(GOOD | {"validYears": [2026, 2025]}).valid_years == (2025, 2026)
    assert parse_template(GOOD).valid_years == ()
    free = parse_template(GOOD | {"validYears": "any"})
    assert free.any_year
    assert free.valid_years == ()
    for bad in ([], [2026, 2026], ["2026"], [26], 2026, [True], "all", "ANY", ["any"]):
        with pytest.raises(TemplateError, match="validYears"):
            parse_template(GOOD | {"validYears": bad})


def test_the_template_set_version_covers_the_pack_templates():
    names = [name for name, _ in pack_template_files("BG")]
    assert names
    assert all(n.startswith("2026/templates/") for n in names)
    assert not any(n.endswith(".example.yaml") for n in names)
    assert len(template_set_version()) == 16


class _English(BulgarianScannerAdapter):
    country = "XT"
    template_locale = "en-XT"
    template_languages = ("eng",)


def test_locale_and_languages_of_a_template_default_from_the_adapter():
    bare = {k: v for k, v in GOOD.items() if k not in {"locale", "languages"}}
    bg = parse_template(bare)
    assert (bg.locale, bg.languages) == ("bg-BG", ("bul",))
    with use_adapter(_English()):
        xt = parse_template(bare)
    assert (xt.locale, xt.languages) == ("en-XT", ("eng",))


class _Counting:
    """Wraps load_templates and remembers each folder it loads."""

    def __init__(self, real):
        self.real, self.calls = real, []

    def __call__(self, directory):
        self.calls.append(directory)
        return self.real(directory)


def test_templates_load_once_per_country_and_root(monkeypatch):
    counting = _Counting(packs.load_templates)
    packs._country_templates.cache_clear()
    monkeypatch.setattr(packs, "load_templates", counting)
    try:
        for year in (2026, 2025, None):
            templates_for("BG", year)
        assert len(counting.calls) == 1
    finally:
        packs._country_templates.cache_clear()
