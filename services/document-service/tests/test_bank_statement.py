"""AF41: bank statement parsers. camt.053 and MT940 become one reconciled model; anything that
does not add up, or tries to make the XML parser expand or fetch something, is refused with a
reason code. Every file here is generated from made-up data."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from docscan.bankstatement import (
    FORMAT_CAMT052,
    FORMAT_CAMT053,
    FORMAT_MT940,
    REASONS,
    StatementError,
    parse_camt052,
    parse_camt053,
    parse_mt940,
    parse_statement,
)

from . import bankstatement_samples as samples


def refused(data: bytes) -> str:
    with pytest.raises(StatementError) as info:
        parse_statement(data)
    assert info.value.code in REASONS
    return info.value.code


@pytest.mark.parametrize("seed", range(6))
def test_camt053_gives_the_normalised_statement(seed):
    opening, rows = samples.lines(seed, count=4 + seed)
    iban, _ = samples.accounts(seed)
    got = parse_statement(samples.camt053(opening, rows, iban=iban))
    assert got.format == FORMAT_CAMT053
    assert len(got.statements) == 1
    st = got.statements[0]
    assert st.iban == iban
    assert st.currency == "EUR"
    assert st.opening_balance == opening
    assert st.closing_balance == samples.closing_of(opening, rows)
    assert (st.period_from, st.period_to) == (date(2026, 11, 1), date(2026, 11, 30))
    assert [t.amount for t in st.transactions] == [r.amount for r in rows]
    assert all(isinstance(t.amount, Decimal) for t in st.transactions)
    first = st.transactions[0]
    assert first.counterparty_name == rows[0].name
    assert first.counterparty_iban == rows[0].iban
    assert first.reference == rows[0].ref
    assert first.booking_date == rows[0].day


@pytest.mark.parametrize("structured", [True, False])
@pytest.mark.parametrize("seed", range(4))
def test_mt940_gives_the_same_model(seed, structured):
    opening, rows = samples.lines(seed, count=3 + seed)
    iban, _ = samples.accounts(seed)
    got = parse_statement(samples.mt940(opening, rows, iban=iban, structured=structured))
    assert got.format == FORMAT_MT940
    st = got.statements[0]
    assert st.iban == iban
    assert st.currency == "EUR"
    assert st.opening_balance == opening
    assert [t.amount for t in st.transactions] == [r.amount for r in rows]
    assert st.closing_balance == samples.closing_of(opening, rows)
    assert st.transactions[0].counterparty_iban == rows[0].iban
    assert (st.transactions[0].counterparty_name is not None) is structured


def test_both_formats_of_one_account_give_identical_amounts_and_dates():
    opening, rows = samples.lines(3, count=6)
    a = parse_statement(samples.camt053(opening, rows)).statements[0]
    b = parse_statement(samples.mt940(opening, rows)).statements[0]
    key = lambda t: (t.booking_date, t.amount, t.counterparty_iban)  # noqa: E731
    assert [key(t) for t in a.transactions] == [key(t) for t in b.transactions]


def test_an_opening_overdraft_and_a_debit_closing_balance():
    rows = [samples.Line(date(2026, 11, 2), Decimal("-10.50"))]
    st = parse_statement(samples.mt940(Decimal("-5.00"), rows)).statements[0]
    assert st.opening_balance == Decimal("-5.00")
    assert st.closing_balance == Decimal("-15.50")
    st = parse_statement(samples.camt053(Decimal("-5.00"), rows)).statements[0]
    assert st.closing_balance == Decimal("-15.50")


def test_decimals_are_exact():
    rows = [
        samples.Line(date(2026, 11, 2), Decimal("0.10")),
        samples.Line(date(2026, 11, 3), Decimal("0.20")),
    ]
    st = parse_statement(samples.camt053(Decimal("0.00"), rows)).statements[0]
    assert st.closing_balance == Decimal("0.30")  # a float sum would be 0.30000000000000004


def test_a_reversal_flips_the_sign_and_an_unbooked_entry_is_skipped():
    opening, rows = samples.lines(1, count=2)
    extra = (
        '<Ntry><Amt Ccy="EUR">1.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><RvslInd>true</RvslInd>'
        "<Sts>BOOK</Sts>"
        "<BookgDt><Dt>2026-11-20</Dt></BookgDt></Ntry>"
        '<Ntry><Amt Ccy="EUR">99.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>PDNG</Sts>'
        "<BookgDt><Dt>2026-11-21</Dt></BookgDt></Ntry></Stmt>"
    )
    closing = samples.closing_of(opening, rows) - Decimal("1.00")  # the reversed credit is -1.00
    xml = samples.camt053(opening, rows, closing=closing).decode().replace("</Stmt>", extra)
    st = parse_statement(xml.encode()).statements[0]
    assert len(st.transactions) == len(rows) + 1
    assert st.transactions[-1].amount == Decimal("-1.00")
    unmoved = samples.camt053(opening, rows).decode().replace("</Stmt>", extra)
    assert refused(unmoved.encode()) == "statement_balance_mismatch"


def test_several_statements_in_one_file():
    opening, rows = samples.lines(2, count=2)
    one = samples.camt053(opening, rows).decode()
    two = one.replace(
        "</BkToCstmrStmt>",
        one[one.index("<Stmt>") : one.index("</BkToCstmrStmt>")] + "</BkToCstmrStmt>",
    )
    assert len(parse_statement(two.encode()).statements) == 2
    mt = samples.mt940(opening, rows)
    assert len(parse_statement(mt + b"\r\n" + mt).statements) == 2


def test_mt940_in_swift_blocks():
    opening, rows = samples.lines(2, count=2)
    body = samples.mt940(opening, rows).decode()
    wrapped = (
        "{1:F01TESTBGSFAXXX0000000000}{2:O9401200261130TESTBGSFAXXX00000000002611301200N}{4:\r\n"
        + body
        + "}"
    )
    assert len(parse_mt940(wrapped.encode()).statements[0].transactions) == 2


@pytest.mark.parametrize("seed", range(5))
def test_a_statement_that_does_not_add_up_is_refused(seed):
    opening, rows = samples.lines(seed, count=4)
    wrong = samples.closing_of(opening, rows) + Decimal("0.01")
    assert refused(samples.camt053(opening, rows, closing=wrong)) == "statement_balance_mismatch"
    assert refused(samples.mt940(opening, rows, closing=wrong)) == "statement_balance_mismatch"


def test_a_missing_balance_a_bad_iban_and_a_bad_amount_are_refused():
    opening, rows = samples.lines(1, count=2)
    xml = samples.camt053(opening, rows).decode()
    no_opening = xml.replace("OPBD", "ITBD")
    assert refused(no_opening.encode()) == "statement_balance_missing"
    iban = samples.accounts()[0]
    assert refused(xml.replace(iban, iban[:-1] + "0").encode()) == "statement_invalid_iban"
    bad = (
        xml.replace(f">{rows[0].amount:.2f}<", ">1e3<", 1)
        if rows[0].amount > 0
        else xml.replace(f">{abs(rows[0].amount):.2f}<", ">1e3<", 1)
    )
    assert refused(bad.encode()) in ("statement_invalid_amount", "statement_balance_mismatch")
    mixed = xml.replace('Ccy="EUR">', 'Ccy="USD">', 1)
    assert refused(mixed.encode()) in ("statement_currency_mismatch", "statement_balance_mismatch")
    mt = samples.mt940(opening, rows).decode()
    assert refused(mt.replace(":60F:", ":60X:").encode()) == "statement_balance_missing"
    assert refused(mt.replace(",", ".").encode()) in (
        "statement_invalid_amount",
        "statement_malformed",
    )


def test_an_invalid_counterparty_iban_is_dropped_not_refused():
    opening, rows = samples.lines(1, count=2)
    xml = samples.camt053(opening, rows).decode().replace(rows[0].iban, "BG00BAD")
    st = parse_statement(xml.encode()).statements[0]
    assert st.transactions[0].counterparty_iban is None


@pytest.mark.parametrize(
    "data",
    [b"", b"hello", b"%PDF-1.7 \n", b"<html></html>", b"\xff\xfe<\x00D\x00", b"\x00\x01\x02"],
)
def test_other_files_are_refused(data):
    refused(data)


def test_other_namespaces_and_a_camt052_body_in_a_camt053_reader_are_refused():
    opening, rows = samples.lines(1, count=1)
    xml = samples.camt053(opening, rows).decode()
    assert (
        refused(xml.replace("urn:iso:std:iso:20022:tech:xsd:", "urn:example:").encode())
        == "statement_unsupported_format"
    )
    report = samples.camt052(opening, rows)
    with pytest.raises(StatementError) as info:
        parse_camt053(report)
    assert info.value.code == "statement_unsupported_format"
    ok = parse_camt053(xml.replace("camt.053.001.08", "camt.053.001.02").encode())
    assert ok.statements


def test_size_limit():
    assert refused(b"<" + b"a" * (5 * 1024 * 1024 + 1)) == "statement_too_large"


# ---------------------------------------------------------------- hostile XML

BILLION_LAUGHS = (
    '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol">'
    '<!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">'
    '<!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">'
    '<!ENTITY lol4 "&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;">]>'
    f'<Document xmlns="{samples.NS}"><BkToCstmrStmt>&lol4;</BkToCstmrStmt></Document>'
)
XXE_FILE = (
    '<?xml version="1.0"?><!DOCTYPE d [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>'
    f'<Document xmlns="{samples.NS}"><BkToCstmrStmt><Stmt><Id>&xxe;</Id></Stmt>'
    "</BkToCstmrStmt></Document>"
)
XXE_HTTP = XXE_FILE.replace("file:///etc/passwd", "http://127.0.0.1:9/x")
PARAMETER_ENTITY = (
    '<?xml version="1.0"?><!DOCTYPE d [<!ENTITY % p SYSTEM "http://127.0.0.1:9/e.dtd">%p;]>'
    f'<Document xmlns="{samples.NS}"/>'
)
EXTERNAL_SUBSET = (
    '<?xml version="1.0"?><!DOCTYPE Document SYSTEM "http://127.0.0.1:9/x.dtd">'
    f'<Document xmlns="{samples.NS}"/>'
)


@pytest.mark.parametrize(
    "hostile",
    [BILLION_LAUGHS, XXE_FILE, XXE_HTTP, PARAMETER_ENTITY, EXTERNAL_SUBSET],
    ids=["billion_laughs", "xxe_file", "xxe_http", "parameter_entity", "external_subset"],
)
def test_hostile_xml_is_refused_before_anything_is_expanded(hostile):
    assert refused(hostile.encode()) == "statement_forbidden_xml"


def test_a_doctype_is_refused_even_in_a_valid_statement():
    opening, rows = samples.lines(1, count=1)
    data = samples.camt053(opening, rows, prolog="<!DOCTYPE Document>")
    assert refused(data) == "statement_forbidden_xml"


def test_deep_and_broken_xml_is_refused():
    deep = f'<Document xmlns="{samples.NS}">' + "<a>" * 200 + "</a>" * 200 + "</Document>"
    assert refused(deep.encode()) == "statement_malformed"
    assert (
        refused(f'<Document xmlns="{samples.NS}"><BkToCstmrStmt>'.encode()) == "statement_malformed"
    )
    assert refused(b"<Document>&undefined;</Document>") in (
        "statement_malformed",
        "statement_unsupported_format",
    )


def test_errors_never_carry_content():
    opening, rows = samples.lines(1, count=2)
    bad = samples.camt053(opening, rows, closing=opening + Decimal(1))
    with pytest.raises(StatementError) as info:
        parse_statement(bad)
    text = f"{info.value} {info.value.code} {info.value.where}"
    assert rows[0].name not in text
    assert samples.accounts()[0] not in text


# ---------------------------------------------------------------- camt.052 (intraday report)
def test_camt052_gives_the_same_model_and_names_its_format():
    opening, rows = samples.lines(2, count=4)
    iban, _ = samples.accounts(2)
    got = parse_statement(samples.camt052(opening, rows, iban=iban))
    assert got.format == FORMAT_CAMT052 == "camt.052"
    [st] = got.statements
    assert (st.iban, st.currency, st.opening_balance) == (iban, "EUR", opening)
    assert st.closing_balance == samples.closing_of(opening, rows)
    assert [t.amount for t in st.transactions] == [r.amount for r in rows]
    assert all(isinstance(t.amount, Decimal) for t in st.transactions)
    assert st.statement_id == "RPT-1"
    assert got.skipped_pending == 0
    assert parse_camt052(samples.camt052(opening, rows)).format == FORMAT_CAMT052


@pytest.mark.parametrize("legacy", [False, True])
def test_pending_entries_are_skipped_counted_and_never_reconciled(legacy):
    opening, rows = samples.lines(4, count=3)
    pending = [samples.Line(date(2026, 11, 30), Decimal("99.99"), ref="PEND1")] * 2
    got = parse_statement(samples.camt052(opening, rows, pending=pending, legacy_status=legacy))
    [st] = got.statements
    assert got.skipped_pending == 2
    assert [t.reference for t in st.transactions] == [r.ref for r in rows]
    assert st.closing_balance == samples.closing_of(opening, rows)
    assert got.to_json()["skippedPending"] == 2


def test_interim_balances_are_ignored_when_the_booked_ones_are_there():
    opening, rows = samples.lines(5, count=2)
    plain = parse_statement(samples.camt052(opening, rows, balances=("OPBD", "CLBD")))
    interim = parse_statement(
        samples.camt052(opening, rows, balances=("OPBD", "ITAV", "ITBD", "CLBD"))
    )
    assert plain.statements == interim.statements


@pytest.mark.parametrize("balances", [("ITBD",), ("ITBD", "ITAV"), ("OPBD", "ITBD"), ("CLBD",), ()])
def test_a_report_without_booked_opening_and_closing_is_refused(balances):
    opening, rows = samples.lines(6, count=2)
    assert refused(samples.camt052(opening, rows, balances=balances)) == "statement_balance_missing"


def test_a_report_that_does_not_add_up_is_refused():
    opening, rows = samples.lines(7, count=2)
    xml = samples.camt052(opening, rows).decode()
    broken = xml.replace(f'Ccy="EUR">{abs(samples.closing_of(opening, rows))}<', 'Ccy="EUR">1.00<')
    assert refused(broken.encode()) == "statement_balance_mismatch"


def test_a_report_keeps_the_currency_of_the_file():
    opening, rows = samples.lines(8, count=2)
    st = parse_statement(samples.camt052(opening, rows, cur="USD")).statements[0]
    assert st.currency == "USD"
    assert {t.currency for t in st.transactions} == {"USD"}


def test_a_report_is_read_with_the_same_xml_hardening():
    opening, rows = samples.lines(9, count=1)
    good = samples.camt052(opening, rows).decode()
    bomb = '<!DOCTYPE d [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;&a;">]>'
    hostile = good.replace("<Document", bomb + "<Document", 1)
    assert refused(hostile.encode()) == "statement_forbidden_xml"
    decl = '<!DOCTYPE d [<!ENTITY x SYSTEM "file:///etc/hosts">]><Document'
    xxe = good.replace("<Document", decl, 1)
    assert refused(xxe.encode()) == "statement_forbidden_xml"


def test_a_booked_entry_of_a_report_and_of_the_end_of_day_statement_share_one_key():
    opening, rows = samples.lines(3, count=5)
    iban, _ = samples.accounts(3)
    report = parse_statement(samples.camt052(opening, rows, iban=iban)).statements[0]
    eod = parse_statement(samples.camt053(opening, rows, iban=iban)).statements[0]
    keys = [t["entryKey"] for t in report.to_json()["transactions"]]
    assert keys == [t["entryKey"] for t in eod.to_json()["transactions"]]
    assert len(set(keys)) == len(keys)
    other = parse_statement(samples.camt053(opening, rows, iban=samples.accounts(4)[0]))
    assert other.statements[0].to_json()["transactions"][0]["entryKey"] != keys[0]
