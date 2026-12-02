"""Runs Alembic migrations at start; stamps databases made by the former home-grown runner."""

from __future__ import annotations

from functools import partial
from pathlib import Path

import psycopg
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Connection

HERE = Path(__file__).parent
LEGACY_TABLE = "schema_migrations"
VERSION_TABLE = "alembic_version"
# The old runner numbered its migrations 1 and 2; they became these revisions, unchanged.
LEGACY_REVISIONS = {1: "0001", 2: "0002"}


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
    top = conn.execute(text(f'select max(version) from "{schema}".{LEGACY_TABLE}')).scalar()
    return LEGACY_REVISIONS.get(top) if top else None


def upgrade(conninfo: str, schema: str = "public") -> None:
    """Bring the schema to the newest revision. Safe to call from every instance at once."""
    engine = create_engine("postgresql+psycopg://", creator=partial(psycopg.connect, conninfo))
    try:
        with engine.begin() as conn:
            conn.execute(text(f'create schema if not exists "{schema}"'))
            conn.execute(text(f'set local search_path to "{schema}"'))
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
