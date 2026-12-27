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
    assert marks == {
        "wave_1": False, "wave_2": True, "wave_3": True, "wave_4": True,
        "final_vat_registered": True,
    }  # fmt: skip
    assert table.currency == "BGN"


def test_the_stages_and_their_cut_off_dates_follow_the_act(table):
    stages = [(p.first_period, p.cut_off) for p in table.phases]
    assert stages == [
        ("2026-01", "2023-12-31"), ("2027-01", "2024-12-31"), ("2028-01", "2025-12-31"),
        ("2029-01", "2026-12-31"), ("2030-01", None),
    ]  # fmt: skip


def test_a_monthly_file_is_due_by_the_end_of_the_following_month(table):
    assert table.due_date("2026-01") == date(2026, 2, 28)
    assert table.due_date("2027-12") == date(2028, 1, 31)
    assert table.due_date("2028-01") == date(2028, 2, 29)
    assert parse("currency: BGN\nphases: []").due_date("2026-01") is None


@pytest.mark.parametrize(
    ("facts", "status", "key"),
    [
        (EntityFacts("large", None, {"netSalesRevenue": Decimal("300000000.01")}),
         PHASE_FOUND, "wave_1"),
        (EntityFacts("large", None, {"taxesAndContributions": Decimal("3500001")}),
         PHASE_FOUND, "wave_1"),
        (EntityFacts("medium", None, {"netSalesRevenue": Decimal("300000000.01")}),
         PHASE_FOUND, "wave_2"),
        (EntityFacts("small", None, {"taxesAndContributions": Decimal("1500000.01"),
                                     "netSalesRevenue": Decimal("15000000")}),
         PHASE_FOUND, "wave_3"),
        (EntityFacts("small", None, {"taxesAndContributions": Decimal("1500000"),
                                     "netSalesRevenue": Decimal("15000000")}),
         PHASE_FOUND, "wave_4"),
        (EntityFacts("micro", True), PHASE_FOUND, "final_vat_registered"),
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
    assert result["phase"]["key"] == "wave_3"  # not above the first two stages' lines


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
def test_a_middle_stage_needs_the_figures(table, size):
    result = assess(table, EntityFacts(size, True))
    assert result["status"] == FACTS_MISSING
    assert result["missing"] == ["netSalesRevenue", "taxesAndContributions"]
    assert result["couldBe"]["key"] == "wave_2"


def test_a_micro_enterprise_without_vat_gets_no_phase(table):
    """The act leaves it out: no obligation is shown, only the last stage with its exception."""
    result = assess(table, EntityFacts("micro", False))
    assert result["status"] == UNDETERMINED
    assert "phase" not in result
    assert result["noLaterThan"] == "2030-01"
    assert result["verify"] is True
    (rest,) = result["candidates"]
    assert "без регистрация по ЗДДС" in rest["says"]["bg"]
    assert rest["verify"]
    assert rest["source"].startswith("https://")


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
    "currency: BGN\nmonthlyDue: {monthsAfterPeriod: 0}\nphases: []",
    "currency: BGN\nmonthlyDue: soon\nphases: []",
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
