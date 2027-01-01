"""The firm's day (AF11): the calendar day in Sofia, as in the Kotlin services."""

from __future__ import annotations

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

FIRM_ZONE = ZoneInfo("Europe/Sofia")


def firm_day(now: datetime | None = None) -> date:
    """The day in Sofia of ``now`` (an aware time; the present when absent)."""
    return (now or datetime.now(UTC)).astimezone(FIRM_ZONE).date()
