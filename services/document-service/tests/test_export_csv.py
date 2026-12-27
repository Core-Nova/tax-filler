"""The tables of a client's archive (AF28): every field of a record is in its row."""

import csv
import io

from docscan.firm.export_build import records_csv


def table(*items):
    return list(csv.DictReader(io.StringIO(records_csv(list(items)))))


def test_a_record_without_data_keeps_its_own_fields():
    # billing's Payment: the amount stands in the record itself, there is no envelope
    payment = {
        "id": "p1",
        "invoiceId": "i1",
        "amount": {"amount": "120.00", "currency": "EUR"},
        "paidOn": "2026-03-02",
        "method": "bank_transfer",
        "createdAt": "2026-03-02T08:00:00Z",
    }
    row = table(payment)[0]
    assert row["invoiceId"] == "i1"
    assert row["amount"] == '{"amount": "120.00", "currency": "EUR"}'
    assert (row["paidOn"], row["method"]) == ("2026-03-02", "bank_transfer")
    assert (row["status"], row["version"]) == ("", "")


def test_an_envelope_gives_its_status_key_its_data_and_what_stands_beside():
    record = {
        "id": "r1",
        "status": {"key": "open", "tone": "warn"},
        "version": 3,
        "clientId": "c1",
        "data": {"name": "=1+1", "total": "-5"},
    }
    row = table(record)[0]
    assert (row["status"], row["version"], row["clientId"]) == ("open", "3", "c1")
    assert (row["name"], row["total"]) == ("'=1+1", "'-5")  # inert in a spreadsheet
    assert "data" not in row


def test_records_of_different_shapes_share_one_header():
    first, second = table({"id": "a", "data": {"x": "1"}}, {"id": "b", "y": "2"})
    assert (first["x"], first["y"]) == ("1", "")
    assert (second["x"], second["y"]) == ("", "2")
