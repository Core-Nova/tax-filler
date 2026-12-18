"""Firm document sorting (AF12): what the rules decided about an arriving file, and the models of
the sort
queue's own records (a person's labelled example, a firm's taught keyword)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from .model import Activity

SYSTEM_ACTOR = "system:document-sorting"
DECIDED_BY_RULES, DECIDED_BY_PERSON = "rules", "person"
UNREADABLE = "unreadable"  # the reason of a file whose text could not be read
KEYWORD_LIMIT = 200  # taught keywords per firm
MAX_WORDS = 6
LONG_NUMBER = re.compile(r"\d{6,}")  # an identifier or account number is not a keyword
DEFAULT_WEIGHT_MAX = 5.0


@dataclass(frozen=True)
class SortEvent:
    """A bus event to publish once the change is saved: the subject name and the ids/codes
    payload."""

    name: str  # "sorted" | "to_sort"
    payload: dict[str, Any]


@dataclass(frozen=True)
class Arrival:
    """What the sorting did to an arriving file: the columns to save, the history lines and the
    event."""

    changes: dict[str, Any]
    lines: list[Activity]
    events: list[SortEvent] = field(default_factory=list)

    @property
    def sorted(self) -> bool:
        return "kind" in self.changes


def clean_keyword(text: str) -> str | None:
    """The phrase as it is stored (trimmed, lower case, single spaces), or None when it may not be
    one:
    too short or long, no letter, too many words, or a long run of digits."""
    phrase = " ".join(text.lower().split())
    words = phrase.split(" ")
    ok = (
        3 <= len(phrase) <= 60
        and len(words) <= MAX_WORDS
        and any(ch.isalpha() for ch in phrase)
        and LONG_NUMBER.search(phrase.replace(" ", "")) is None
    )
    return phrase if ok else None
