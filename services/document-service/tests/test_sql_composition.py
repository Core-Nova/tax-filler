"""Dynamic SQL is composed from literals and allow-listed identifiers only (CE11, ruff S608): a
column name that is not on the call site's list is refused before any statement is built, and
values only ever travel as bound parameters."""

from __future__ import annotations

import uuid

import pytest

from docscan.firm.model import Activity
from docscan.firm.repository import (
    EDITABLE_COLUMNS,
    INSERT_COLUMNS,
    FileRepository,
    assignments,
    column_list,
)
from docscan.firm.store_repository import StoreRepository
from docscan.repositories.db import Database

HOSTILE = "name = 1, status = (select 1); --"


class NoDatabase:
    """Stands in for FirmDatabase: a refused call must never reach a connection."""

    def bound(self, firm_id: str):
        pytest.fail("a statement was about to run")


def test_an_unknown_column_is_refused():
    with pytest.raises(ValueError, match="unknown column"):
        column_list(["name", HOSTILE], EDITABLE_COLUMNS)


def test_allowed_columns_become_quoted_identifiers_and_values_stay_placeholders():
    text = assignments(["name", "note"], EDITABLE_COLUMNS).as_string(None)
    assert text == 'version = version + 1, updated_at = now(), "name" = %s, "note" = %s'


def test_insert_refuses_a_hostile_key_before_touching_the_database():
    files = FileRepository(NoDatabase())
    row = {"id": uuid.uuid4(), HOSTILE: "x"}
    with pytest.raises(ValueError, match="unknown column"):
        files.insert("firm-1", row, Activity("actor-1", "created"))


def test_insert_columns_include_every_creation_column_and_nothing_hostile():
    assert {"id", "source", "uploaded_by", "request_id", "request_item_id"} <= INSERT_COLUMNS
    assert HOSTILE not in INSERT_COLUMNS


def test_update_refuses_a_hostile_key_before_touching_the_database():
    files = FileRepository(NoDatabase())
    with pytest.raises(ValueError, match="unknown column"):
        files.update("firm-1", uuid.uuid4(), 1, {HOSTILE: "x"}, [])


def test_a_version_promotion_refuses_a_column_outside_its_own_list():
    store = StoreRepository(NoDatabase())
    current = {"id": uuid.uuid4(), "version": 1}
    with pytest.raises(ValueError, match="unknown column"):
        store.promote("firm-1", current, {"number": 2}, {"name": "x"}, Activity("a-1", "x"))


def test_a_status_change_refuses_an_unknown_column_without_a_connection():
    db = Database("host=unreachable.invalid connect_timeout=1")  # the pool is not opened
    with pytest.raises(ValueError, match="unknown column"):
        db.transition(uuid.uuid4(), "done", **{HOSTILE: 1})
