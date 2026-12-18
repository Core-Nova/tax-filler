"""CY21: XT, a fictional country for tests only, is scanned with no change to the core.

The XT scanner adapter (``tests/docscan_xt``) is registered the way a real one is, as an entry point
of ``taxfiller.scanner_adapters``; the process is switched to it by configuration alone
(``SCAN_COUNTRY=XT``); its template comes from the XT pack (``rulepacks/XT/2026/templates`` in
jurisdictions/xt, the test-only adapter module) through ``DOCSCAN_PACKS``. A synthetic wage
statement is generated and scanned end to end by the core pipeline.
"""

import json
import re
import tomllib
from importlib.metadata import EntryPoint, entry_points
from pathlib import Path

import pytest

from docscan.config import Settings
from docscan.pipeline import adapters, packs
from docscan.pipeline.adapters import ENTRY_POINT_GROUP, current_adapter
from docscan.pipeline.engine import scan
from tests.docscan_xt import XtScannerAdapter
from tests.docscan_xt.adapter import is_valid_xtin

SERVICE = Path(__file__).resolve().parents[1]
REPO = SERVICE.parents[1]
# the packs of fictional test countries (scripts/lib/rulepacks.mjs TEST_PACKS_REL)
XT_PACKS = REPO / "jurisdictions" / "xt" / "src" / "main" / "resources" / "rulepacks"
XT_ENTRY_POINT = EntryPoint(
    name="XT", value="tests.docscan_xt.adapter:XtScannerAdapter", group=ENTRY_POINT_GROUP
)


@pytest.fixture
def xt_country(monkeypatch):
    """The installed adapters plus XT's entry point, SCAN_COUNTRY=XT and the XT packs."""
    installed = list(entry_points(group=ENTRY_POINT_GROUP))
    monkeypatch.setattr(adapters, "entry_points", lambda **_: [*installed, XT_ENTRY_POINT])
    monkeypatch.setenv(adapters.COUNTRY_ENV, "XT")
    monkeypatch.setenv(packs.PACKS_ENV, str(XT_PACKS))
    adapters.reset()
    yield
    adapters.reset()


def test_scan_country_xt_selects_the_xt_adapter_through_its_entry_point(xt_country):
    assert adapters.registry().countries == ("BG", "XT")
    adapter = current_adapter()
    assert isinstance(adapter, XtScannerAdapter)
    assert adapter.ocr_languages == "eng"
    assert Settings().scan_subject == "document.scan.requested.XT"


def test_the_xt_template_comes_from_the_xt_pack(xt_country):
    templates = packs.templates_for("XT", 2026)
    assert [(t.doc_type, t.layout) for t in templates] == [("xt_wage_statement", "standard")]
    assert templates[0].fields["employee_number"].type == "xtin"  # the adapter's identifier type
    assert packs.templates_for("BG", 2026) == ()  # the XT packs root holds no other country


def test_a_synthetic_xt_wage_statement_is_scanned_end_to_end(xt_country, tmp_path):
    adapter = current_adapter()
    (expected,) = adapter.generate_samples(tmp_path, 1, 21)
    pdf = (tmp_path / "xt_wage_statement.standard.00.pdf").read_bytes()
    assert json.loads((tmp_path / "xt_wage_statement.standard.00.json").read_text()) == expected
    result = scan(pdf, "statement.pdf", tax_year=2026)
    assert (result.doc_type, result.layout, result.source) == (
        "xt_wage_statement",
        "standard",
        "text_layer",
    )
    assert result.status == "ok", result.to_json()
    values = {key: field.value for key, field in result.fields.items()}
    assert values == expected["fields"]
    assert is_valid_xtin(values["employee_number"])
    assert [c.status for c in result.checks] == ["passed"]


def test_the_xt_adapter_never_ships():
    """Tests only: no entry point of the distribution, no packaged module, nothing in the image."""
    project = tomllib.loads((SERVICE / "pyproject.toml").read_text(encoding="utf-8"))
    assert set(project["project"]["entry-points"][ENTRY_POINT_GROUP]) == {"BG"}
    wheel = project["tool"]["hatch"]["build"]["targets"]["wheel"]["packages"]
    assert not any("tests" in p for p in wheel)
    dockerfile = (SERVICE / "Dockerfile").read_text(encoding="utf-8")
    assert not re.search(r"COPY .*services/document-service/tests", dockerfile)
    assert "jurisdictions" not in dockerfile
    assert "XT" not in {ep.name for ep in entry_points(group=ENTRY_POINT_GROUP)}
