"""Alembic migrations on the real local PostgreSQL, each in its own schema."""

from __future__ import annotations

import uuid
from functools import partial

import psycopg
import pytest
from alembic import command
from psycopg import sql
from sqlalchemy import create_engine, text

from docscan.config import Settings
from docscan.migrations.runner import InvalidSchemaNameError, _config, upgrade

LEGACY_V1 = """
create table document (
    id uuid primary key, owner_id text not null, case_id text not null, tax_year integer not null,
    status text not null, storage_key text not null, size bigint not null,
    content_type text not null, actor_id text not null
);
create table schema_migrations (
    version integer primary key, applied_at timestamptz not null default now());
insert into schema_migrations (version) values (1), (2);
alter table document add column attempts integer not null default 1;
"""


@pytest.fixture
def conninfo() -> str:
    return Settings().database_url


@pytest.fixture
def schema(conninfo):
    name = f"t_mig_{uuid.uuid4().hex[:10]}"
    yield name
    with psycopg.connect(conninfo, autocommit=True) as c:
        c.execute(sql.SQL("drop schema if exists {} cascade").format(sql.Identifier(name)))


def _columns(conninfo: str, schema: str, table: str) -> set[str]:
    with psycopg.connect(conninfo) as c:
        rows = c.execute(
            "select column_name from information_schema.columns "
            "where table_schema=%s and table_name=%s",
            (schema, table),
        ).fetchall()
    return {r[0] for r in rows}


def _version(conninfo: str, schema: str) -> list[str]:
    with psycopg.connect(conninfo) as c:
        query = sql.SQL("select version_num from {}").format(
            sql.Identifier(schema, "alembic_version")
        )
        return [r[0] for r in c.execute(query)]


def _count(schema: str, table: str) -> sql.Composed:
    return sql.SQL("select count(*) from {}").format(sql.Identifier(schema, table))


@pytest.mark.parametrize(
    "hostile", ['x"; drop table document; --', "Public", "a b", "", "x" * 64, "a.b"]
)
def test_a_schema_name_that_is_not_a_plain_identifier_is_refused_before_any_sql(hostile):
    # an unreachable server: any statement sent would fail with a connection error instead
    with pytest.raises(InvalidSchemaNameError):
        upgrade("host=unreachable.invalid connect_timeout=1", hostile)


def test_upgrade_on_an_empty_schema_creates_the_tables(conninfo, schema):
    upgrade(conninfo, schema)
    assert {"id", "owner_id", "status", "attempts", "updated_at"} <= _columns(
        conninfo, schema, "document"
    )
    assert {"document_id", "result_json"} <= _columns(conninfo, schema, "extraction")
    assert {"document_id", "version"} <= _columns(conninfo, schema, "extraction_version")
    # AC09 (0006): the wrapped data keys and the mark of sealed objects
    assert {"taxpayer_id", "kek_id", "wrapped_key", "shredded_at"} <= _columns(
        conninfo, schema, "taxpayer_data_key"
    )
    assert "object_key_id" in _columns(conninfo, schema, "document")
    # AF12 (0007): what the sorting rules found, the labelled examples and the firm's keywords
    assert {"sort_doc_type", "sort_confidence", "sort_by", "sort_fields"} <= _columns(
        conninfo, schema, "firm_file"
    )
    assert {"file_id", "kind", "labelled_by"} <= _columns(conninfo, schema, "sort_example")
    assert {"firm_id", "kind", "keyword", "weight"} <= _columns(conninfo, schema, "sort_keyword")
    # AF41 (0008): the normalised bank statement of a firm file
    assert {"file_id", "iban", "statement", "transactions"} <= _columns(
        conninfo, schema, "bank_statement"
    )
    # AF11 (0009): document status and versions of a file, the versions table and the last visits
    assert {"doc_status", "archived_at", "revision"} <= _columns(conninfo, schema, "firm_file")
    assert {"file_id", "number", "storage_key"} <= _columns(conninfo, schema, "firm_file_version")
    assert {"member_sub", "entity_key", "visited_at"} <= _columns(conninfo, schema, "file_visit")
    # AF14a (0010): a firm file may have no client yet
    with psycopg.connect(conninfo) as c:
        nullable = c.execute(
            "select is_nullable from information_schema.columns where table_schema=%s "
            "and table_name='firm_file' and column_name='client_id'",
            (schema,),
        ).fetchone()
    assert nullable[0] == "YES"
    # AF28 (0011): retention per entity, its erasure runs and the mark on an erased file
    assert {"erased_at", "erasure_id"} <= _columns(conninfo, schema, "firm_file")
    assert {"entity_id", "closed_on", "keep_years", "legal_hold", "version"} <= _columns(
        conninfo, schema, "entity_retention"
    )
    assert {"actor_id", "files", "versions", "bytes", "kept", "failed"} <= _columns(
        conninfo, schema, "entity_erasure"
    )
    # AF27 (0012): the firm-wide export and the clients it covers
    assert {"requested_by", "status", "clients_total", "clients_done", "left_out"} <= _columns(
        conninfo, schema, "firm_export"
    )
    assert {"export_id", "client_id", "position", "done_at"} <= _columns(
        conninfo, schema, "firm_export_client"
    )
    # V23 (0013): the confidential mark of a firm file and why it is set
    assert {"confidential", "confidential_reason"} <= _columns(conninfo, schema, "firm_file")
    # L1-12 (0018): since when a file is evidence and when it was released for deletion
    assert {"aml_evidence_at", "aml_released_at"} <= _columns(conninfo, schema, "firm_file")
    # AF41 (0015): the account mapping per client, journal imports and their lines
    assert {"client_id", "entity_key", "version", "row_count"} <= _columns(
        conninfo, schema, "account_mapping"
    )
    assert {"source_account", "target_account", "label"} <= _columns(
        conninfo, schema, "account_mapping_row"
    )
    assert {"status", "sha256", "total", "unmapped", "mapping_version", "expires_at"} <= _columns(
        conninfo, schema, "journal_import"
    )
    assert {"debit_account", "debit_target", "amount", "counterparty_eik"} <= _columns(
        conninfo, schema, "journal_import_line"
    )
    assert _version(conninfo, schema) == ["0020"]


def test_upgrade_twice_changes_nothing(conninfo, schema):
    upgrade(conninfo, schema)
    upgrade(conninfo, schema)
    assert _version(conninfo, schema) == ["0020"]


def _downgrade(conninfo: str, schema: str, revision: str) -> None:
    engine = create_engine("postgresql+psycopg://", creator=partial(psycopg.connect, conninfo))
    try:
        with engine.begin() as conn:
            quoted = conn.dialect.identifier_preparer.quote_identifier(schema)
            conn.execute(text("select set_config('search_path', :p, true)"), {"p": quoted})
            command.downgrade(_config(conn, schema), revision)
    finally:
        engine.dispose()


def test_0012_downgrades_to_0011_and_upgrades_again(conninfo, schema):
    upgrade(conninfo, schema)
    _downgrade(conninfo, schema, "0011")
    assert _version(conninfo, schema) == ["0011"]
    assert _columns(conninfo, schema, "firm_export") == set()
    assert _columns(conninfo, schema, "firm_export_client") == set()
    upgrade(conninfo, schema)
    assert _version(conninfo, schema) == ["0020"]
    assert "lease_token" in _columns(conninfo, schema, "firm_export")


def test_0013_downgrades_to_0012_and_upgrades_again(conninfo, schema):
    upgrade(conninfo, schema)
    _downgrade(conninfo, schema, "0012")
    assert _version(conninfo, schema) == ["0012"]
    assert not {"confidential", "confidential_reason"} & _columns(conninfo, schema, "firm_file")
    upgrade(conninfo, schema)
    assert _version(conninfo, schema) == ["0020"]
    assert "confidential" in _columns(conninfo, schema, "firm_file")


def test_0014_widens_the_statement_format_check_and_downgrades(conninfo, schema):
    upgrade(conninfo, schema)
    with psycopg.connect(conninfo) as c:
        check = c.execute(
            "select pg_get_constraintdef(oid) from pg_constraint where conname = "
            "'bank_statement_format_check' and connamespace = %s::regnamespace",
            (schema,),
        ).fetchone()[0]
    assert "camt.052" in check
    _downgrade(conninfo, schema, "0013")
    assert _version(conninfo, schema) == ["0013"]
    with psycopg.connect(conninfo) as c:
        check = c.execute(
            "select pg_get_constraintdef(oid) from pg_constraint where conname = "
            "'bank_statement_format_check' and connamespace = %s::regnamespace",
            (schema,),
        ).fetchone()[0]
    assert "camt.052" not in check
    upgrade(conninfo, schema)
    assert _version(conninfo, schema) == ["0020"]


def _numeric_columns(conninfo: str, schema: str) -> dict[tuple[str, str], str]:
    with psycopg.connect(conninfo) as c:
        rows = c.execute(
            "select table_name, column_name, data_type from information_schema.columns "
            "where table_schema = %s and column_name in ('total', 'amount')",
            (schema,),
        ).fetchall()
    return {(r[0], r[1]): r[2] for r in rows}


def _security(conninfo: str, schema: str, table: str) -> tuple[bool, bool]:
    with psycopg.connect(conninfo) as c:
        row = c.execute(
            "select relrowsecurity, relforcerowsecurity from pg_class "
            "where relname = %s and relnamespace = %s::regnamespace",
            (table, schema),
        ).fetchone()
    return bool(row[0]), bool(row[1])


def test_0015_keeps_money_as_numeric_forces_row_security_and_downgrades(conninfo, schema):
    upgrade(conninfo, schema)
    assert _numeric_columns(conninfo, schema) == {
        ("journal_import", "total"): "numeric",
        ("journal_import_line", "amount"): "numeric",
    }
    for table in (
        "account_mapping",
        "account_mapping_row",
        "journal_import",
        "journal_import_line",
    ):
        assert _security(conninfo, schema, table) == (True, True), table
    _downgrade(conninfo, schema, "0014")
    assert _version(conninfo, schema) == ["0014"]
    for table in (
        "account_mapping",
        "account_mapping_row",
        "journal_import",
        "journal_import_line",
    ):
        assert _columns(conninfo, schema, table) == set(), table
    upgrade(conninfo, schema)
    assert _version(conninfo, schema) == ["0020"]
    assert "sha256" in _columns(conninfo, schema, "journal_import")


def test_0018_downgrades_to_0017_and_upgrades_again(conninfo, schema):
    upgrade(conninfo, schema)
    _downgrade(conninfo, schema, "0017")
    assert _version(conninfo, schema) == ["0017"]
    assert not {"aml_evidence_at", "aml_released_at"} & _columns(conninfo, schema, "firm_file")
    upgrade(conninfo, schema)
    assert "aml_released_at" in _columns(conninfo, schema, "firm_file")


def test_0020_downgrades_to_0019_and_upgrades_again(conninfo, schema):
    upgrade(conninfo, schema)
    assert {"request_id", "firm_id", "client_id", "kept"} <= _columns(
        conninfo, schema, "scope_erasure"
    )
    _downgrade(conninfo, schema, "0019")
    assert _columns(conninfo, schema, "scope_erasure") == set()
    upgrade(conninfo, schema)
    assert _version(conninfo, schema) == ["0020"]


def test_0019_leaves_existing_evidence_confirmed_and_downgrades(conninfo, schema):
    upgrade(conninfo, schema)
    _downgrade(conninfo, schema, "0018")
    assert "aml_unconfirmed" not in _columns(conninfo, schema, "firm_file")
    upgrade(conninfo, schema)
    with psycopg.connect(conninfo) as c:
        default = c.execute(
            "select column_default from information_schema.columns where table_schema=%s "
            "and table_name='firm_file' and column_name='aml_unconfirmed'",
            (schema,),
        ).fetchone()
    assert default[0] == "false"  # a row from before the migration is not provisional


def test_a_database_made_by_the_former_runner_is_stamped_not_recreated(conninfo, schema):
    with psycopg.connect(conninfo, autocommit=True) as c:
        c.execute(sql.SQL("create schema {}").format(sql.Identifier(schema)))
        c.execute(sql.SQL("set search_path to {}").format(sql.Identifier(schema)))
        c.execute(LEGACY_V1)
        c.execute(
            "insert into document (id, owner_id, case_id, tax_year, status, storage_key, size, "
            "content_type, actor_id) values (gen_random_uuid(), 'o', 'c', 2025, 'done', 'k', 1, "
            "'image/png', 'a')"
        )
    upgrade(conninfo, schema)  # would fail with "relation already exists" if it recreated them
    assert _version(conninfo, schema) == ["0020"]
    with psycopg.connect(conninfo) as c:
        assert c.execute(_count(schema, "document")).fetchone()[0] == 1
        assert c.execute(_count(schema, "schema_migrations")).fetchone()[0] == 2
        # AC01 (0005): the existing document is keyed by its owner as its taxpayer
        taxpayer = sql.SQL("select taxpayer_id from {}").format(sql.Identifier(schema, "document"))
        assert c.execute(taxpayer).fetchone()[0] == "o"
