"""The firm's day is the day in Sofia (AF11): UTC is a day behind until 02:00, 03:00 in summer."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime

import pytest

from docscan.firm import bridges, days, ingest
from docscan.firm.days import firm_day


@pytest.mark.parametrize(
    ("now", "day"),
    [
        (datetime(2026, 12, 31, 21, 59, tzinfo=UTC), date(2026, 12, 31)),
        (datetime(2026, 12, 31, 22, 0, tzinfo=UTC), date(2027, 1, 1)),
        (datetime(2027, 6, 30, 21, 0, tzinfo=UTC), date(2027, 7, 1)),
    ],
)
def test_the_day_changes_at_midnight_in_sofia(now, day):
    assert firm_day(now) == day


class _NewYearsNight(datetime):
    @classmethod
    def now(cls, tz=None):
        return datetime(2026, 12, 31, 22, 30, tzinfo=UTC).astimezone(tz)


def test_a_file_with_no_year_and_the_saft_check_take_the_new_year(monkeypatch):
    monkeypatch.setattr(days, "datetime", _NewYearsNight)
    req = ingest.Ingest("firm", uuid.uuid4(), "invoice.pdf", "application/pdf", b"%PDF")
    assert ingest.IngestService._row(req, uuid.uuid4(), "key", 1)["year"] == 2027
    assert bridges.BridgeService("bg", None, (None, None, None))._today() == date(2027, 1, 1)
