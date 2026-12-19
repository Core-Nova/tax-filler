"""Runs Alembic migrations at start; stamps databases made by the former home-grown runner."""

from __future__ import annotations

import re
from functools import partial
from pathlib import Path

import psycopg
from alembic import command
from alembic.config import Config
from sqlalchemy import Column, Integer, MetaData, Table, create_engine, func, select, text
from sqlalchemy.engine import Connection
from sqlalchemy.schema import CreateSchema

HERE = Path(__file__).parent
LEGACY_TABLE = "schema_migrations"
VERSION_TABLE = "alembic_version"
# The old runner numbered its migrations 1 and 2; they became these revisions, unchanged.
LEGACY_REVISIONS = {1: "0001", 2: "0002"}
# a schema name is an unquoted lower-case PostgreSQL identifier (the tests give each run its own)
SCHEMA_NAME = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


class InvalidSchemaNameError(ValueError):
    def __init__(self) -> None:
        super().__init__("invalid schema name")


def check_schema(schema: str) -> str:
    """The name itself when it is a plain identifier; anything else is refused before any SQL."""
    if not SCHEMA_NAME.match(schema):
        raise InvalidSchemaNameError
    return schema


def _config(connection: Connection, schema: str) -> Config:
    cfg = Config()
    cfg.set_main_option("script_location", str(HERE))
    cfg.attributes["connection"] = connection
    cfg.attributes["schema"] = schema
    return cfg


def _has_table(conn: Connection, schema: str, name: str) -> bool:
    return bool(
        conn.execute(
            text("select 1 from information_schema.tables where table_schema=:s and table_name=:t"),
            {"s": schema, "t": name},
        ).first()
    )


def _legacy_revision(conn: Connection, schema: str) -> str | None:
    """Revision matching what the old runner applied, or None (new or already stamped db)."""
    if _has_table(conn, schema, VERSION_TABLE) or not _has_table(conn, schema, LEGACY_TABLE):
        return None
    legacy = Table(LEGACY_TABLE, MetaData(schema=schema), Column("version", Integer))
    top = conn.execute(select(func.max(legacy.c.version))).scalar()
    return LEGACY_REVISIONS.get(top) if top else None


def upgrade(conninfo: str, schema: str = "public") -> None:
    """Bring the schema to the newest revision. Safe to call from every instance at once."""
    check_schema(schema)
    engine = create_engine("postgresql+psycopg://", creator=partial(psycopg.connect, conninfo))
    try:
        with engine.begin() as conn:
            conn.execute(CreateSchema(schema, if_not_exists=True))
            quoted = conn.dialect.identifier_preparer.quote_identifier(schema)
            conn.execute(text("select set_config('search_path', :p, true)"), {"p": quoted})
            lock = text("select pg_advisory_xact_lock(hashtext(:k))")
            conn.execute(lock, {"k": f"docmig:{schema}"})
            cfg = _config(conn, schema)
            legacy = _legacy_revision(conn, schema)
            if legacy:
                # The tables exist already: record the baseline instead of creating them again.
                # schema_migrations stays, because the previous release still reads it.
                command.stamp(cfg, legacy)
            command.upgrade(cfg, "head")
    finally:
        engine.dispose()
