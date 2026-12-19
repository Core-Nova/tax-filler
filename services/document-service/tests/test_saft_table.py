"""AF41 phase 2: the SAF-T roll-out table is data and the check only matches facts against it. The
amounts are made up; no real company's figures."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from docscan.firm.bridges_csv import index_csv, statement_csv
from docscan.saft import (
    FACTS_MISSING,
    PHASE_FOUND,
    UNDETERMINED,
    EntityFacts,
    SaftTableError,
    assess,
    load_table,
    parse,
)
from docscan.saft.table import TABLES_DIR


@pytest.fixture
def table():
    found = load_table("BG", date(2026, 12, 18))
    assert found is not None
    return found


def test_every_shipped_table_parses_and_every_phase_names_a_source():
    files = sorted(TABLES_DIR.glob("*/*.yaml"))
    assert files, "no SAF-T table"
    for path in files:
        t = parse(path.read_text(encoding="utf-8"))
        assert t.country == path.parent.name
        assert t.edition == int(path.stem)
        assert all(p.sources and p.first_period for p in t.phases)
        assert t.undetermined.get("verify") is True


def test_only_the_two_source_wave_is_unmarked_every_other_date_is_verify(table):
    marks = {p.key: p.verify for p in table.phases}
    assert marks == {"wave_1": False, "final_vat_registered": True, "final_remaining": True}
    assert table.currency == "BGN"


@pytest.mark.parametrize(
    ("facts", "status", "key"),
    [
        (EntityFacts("large", None, {"netSalesRevenue": Decimal("300000000.01")}),
         PHASE_FOUND, "wave_1"),
        (EntityFacts("large", None, {"taxesAndContributions": Decimal("3500001")}),
         PHASE_FOUND, "wave_1"),
        (EntityFacts("micro", True), PHASE_FOUND, "final_vat_registered"),
        (EntityFacts("micro", False), PHASE_FOUND, "final_remaining"),
    ],
)  # fmt: skip
def test_a_phase_is_found_from_the_facts(table, facts, status, key):
    result = assess(table, facts)
    assert result["status"] == status
    assert result["phase"]["key"] == key
    assert result["table"] == "BG-2026"


def test_the_threshold_is_strictly_above(table):
    at = {"netSalesRevenue": Decimal("300000000"), "taxesAndContributions": Decimal("3500000")}
    result = assess(table, EntityFacts("large", None, at))
    assert result["status"] == UNDETERMINED


def test_missing_facts_are_named_and_never_guessed(table):
    result = assess(table, EntityFacts("large"))
    assert result["status"] == FACTS_MISSING
    assert result["missing"] == ["netSalesRevenue", "taxesAndContributions"]
    assert result["couldBe"]["key"] == "wave_1"
    assert result["couldBe"]["cutOff"] == "2023-12-31"
    one = assess(table, EntityFacts("large", None, {"netSalesRevenue": Decimal(5)}))
    assert one["status"] == FACTS_MISSING
    assert one["missing"] == ["taxesAndContributions"]
    assert assess(table, EntityFacts("micro"))["missing"] == ["vatRegistered"]


@pytest.mark.parametrize("size", ["small", "medium"])
def test_middle_waves_are_not_encoded_the_candidates_are_shown(table, size):
    result = assess(table, EntityFacts(size, True))
    assert result["status"] == UNDETERMINED
    assert "phase" not in result
    assert result["noLaterThan"] == "2030-01"
    assert result["verify"] is True
    assert {c["firstPeriod"] for c in result["candidates"]} == {"2028-01", "2029-01"}
    assert all(c["verify"] and c["source"].startswith("https://") for c in result["candidates"])


def test_the_edition_is_the_latest_year_not_after_the_date():
    assert load_table("BG", date(2031, 5, 1)).edition >= 2026
    assert load_table("BG", date(2025, 12, 31)) is None
    assert load_table("XX", date(2026, 1, 1)) is None


HEAD = "currency: BGN\nphases: [{key: a, "
BAD_TABLES = [
    "phases: nope",
    "currency: lev\nphases: []",
    HEAD + "firstPeriod: '2026-13', sizeClasses: [large], sources: [x]}]",
    HEAD + "firstPeriod: '2026-01', sizeClasses: [huge], sources: [x]}]",
    HEAD + "firstPeriod: '2026-01', sizeClasses: [large]}]",
    HEAD + "firstPeriod: '2026-01', sizeClasses: [large], sources: [x],"
    " anyOf: [{fact: profit, above: '1'}]}]",
    HEAD + "firstPeriod: '2026-01', sizeClasses: [large], sources: [x],"
    " anyOf: [{fact: netSalesRevenue, above: '-1'}]}]",
]


@pytest.mark.parametrize("text", BAD_TABLES)
def test_a_malformed_table_is_refused(text):
    with pytest.raises(SaftTableError):
        parse(text)


STATEMENT = {
    "format": "camt.053",
    "statements": [
        {
            "iban": "BG00TEST00000000000000",
            "currency": "EUR",
            "periodFrom": "2026-11-01",
            "periodTo": "2026-11-30",
            "openingBalance": "-10.50",
            "closingBalance": "89.25",
            "transactions": [
                {"bookingDate": "2026-11-02", "amount": "100.00", "currency": "EUR",
                 "counterpartyName": "=HYPERLINK(\"x\")", "reference": "-1+1"},
                {"bookingDate": "2026-11-03", "valueDate": "2026-11-04", "amount": "-0.25",
                 "currency": "EUR", "counterpartyName": "Фиктивна Компания ООД"},
            ],
        }
    ],
}  # fmt: skip


def test_the_statement_layout_has_unsigned_amounts_a_direction_and_inert_text():
    text = statement_csv(STATEMENT)
    lines = text.split("\r\n")
    assert lines[0].startswith("rowType,statement,statementId,iban,currency,date,valueDate,amount,")
    assert lines[1] == "opening,1,,BG00TEST00000000000000,EUR,2026-11-01,,10.50,D,,,"
    assert lines[2].endswith(',100.00,C,"\'=HYPERLINK(""x"")",,\'-1+1')
    assert ",0.25,D,Фиктивна Компания ООД" in lines[3]
    assert lines[4] == "closing,1,,BG00TEST00000000000000,EUR,2026-11-30,,89.25,C,,,"
    total = Decimal("-10.50") + Decimal("100.00") - Decimal("0.25")
    assert total == Decimal("89.25")
    semi = statement_csv(STATEMENT, "semicolon").split("\r\n")[1]
    assert semi == "opening;1;;BG00TEST00000000000000;EUR;2026-11-01;;10.50;D;;;"


def test_the_index_layout_lists_metadata_and_makes_names_inert():
    row = {
        "id": "00000000-0000-0000-0000-000000000001", "entity_id": None, "year": 2026,
        "period": "2026-11", "kind": "sales_invoices", "status": "received", "doc_status": "new",
        "source": "upload", "name": "@invoice.pdf", "content_type": "application/pdf", "size": 10,
        "page_count": 1, "created_at": None,
    }  # fmt: skip
    lines = index_csv([row]).split("\r\n")
    assert lines[0].startswith("fileId,entityId,year,period,kind,status,docStatus,source,name,")
    assert "'@invoice.pdf" in lines[1]
    assert lines[1].endswith(",/v1/files/00000000-0000-0000-0000-000000000001/content")
