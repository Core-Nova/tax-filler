"""Scrubs an error report before it leaves the process (ADR 0005; same rules as the BFF's
errorScrubber.ts and libs/web ErrorScrubber.kt).

1. The SAME patterns the log pipeline masks (``log-patterns.json``, a copy of
   deploy/platform/monitoring/log-patterns.json that a test compares), applied in order, the
   capture group of each match replaced. ASCII word boundaries, as JavaScript and RE2 have them.
2. Stricter rules of its own, because an error message is free text: names (two or more capitalised
   words in a row), any Cyrillic word, UUIDs, runs of 6+ digits, file names of documents and paths.
   Text is cut to 500 characters; at most 20 scalar extras.
3. A final check: the serialised event must match none of the shared patterns, else it is dropped.
"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from math import isfinite
from pathlib import Path
from typing import Any

MAX_TEXT = 500
MAX_EXTRA_KEYS = 20
SHIPPED_PATTERNS = Path(__file__).with_name("log-patterns.json")

_WORD = re.compile(r"[^\W\d_]+")
_BLANKS = re.compile(r"[ \t]+")
_OWN_RULES: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"[Ѐ-ԯ]+"), "[text]"),  # any Cyrillic word: free text typed by a person
    (re.compile(r"(?i)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b"), "[id]"),
    (re.compile(r"\d{6,}"), "[number]"),
)
_FILE_NAME = re.compile(
    r"[^\s/\\'\"<>|:*?]+\.(?:pdf|png|jpe?g|tiff?|bmp|gif|webp|heic|csv|xml|xlsx?|xlsm|zip|txt"
    r"|docx?|odt|json)\b",
    re.IGNORECASE,
)
_PATH = re.compile(r"(?:[A-Za-z]:)?(?:[\\/][^\s'\"\\/]+){2,}")


class ScrubError(Exception):
    """The patterns are unusable; every event is dropped."""

    def __init__(self) -> None:
        super().__init__("no redaction patterns")


def load_patterns(path: Path | str | None = None) -> list[tuple[re.Pattern[str], str]]:
    """The shared pattern list, compiled; raises when missing, empty or not compilable."""
    source = Path(path) if path else SHIPPED_PATTERNS
    raw = json.loads(source.read_text(encoding="utf-8")).get("patterns") or []
    if not raw:
        raise ScrubError
    return [(re.compile(p["regex"], re.ASCII), str(p["replace"])) for p in raw]


def _is_capitalised(word: str) -> bool:
    return len(word) > 1 and word[0].isupper() and word[1:].islower()


def _runs(text: str, words: list[re.Match[str]]) -> list[tuple[int, int]]:
    """Index pairs (first, last) of capitalised words joined by blanks, at least two words long."""
    runs: list[tuple[int, int]] = []
    first = last = -1
    for i, word in enumerate(words):
        joined = last == i - 1 and _BLANKS.fullmatch(text[words[last].end() : word.start()])
        if _is_capitalised(word.group()) and first >= 0 and joined:
            last = i
            continue
        if last > first:
            runs.append((first, last))
        first = last = i if _is_capitalised(word.group()) else -1
    if last > first:
        runs.append((first, last))
    return runs


def mask_names(text: str) -> str:
    """Two or more capitalised words (Latin or Cyrillic) separated by blanks become ``[name]``."""
    words = list(_WORD.finditer(text))
    out = text
    for first, last in reversed(_runs(text, words)):
        out = out[: words[first].start()] + "[name]" + out[words[last].end() :]
    return out


def _group_replaced(match: re.Match[str], replace: str) -> str:
    """The match with its first capture group replaced (the whole match when it has none)."""
    if match.re.groups < 1 or match.group(1) is None:
        return match.group(0)
    start, end = match.span(1)
    offset = match.start()
    return match.group(0)[: start - offset] + replace + match.group(0)[end - offset :]


def _mask_group(text: str, regex: re.Pattern[str], replace: str) -> str:
    out: list[str] = []
    last = 0
    for match in regex.finditer(text):
        out.append(text[last : match.start()])
        out.append(_group_replaced(match, replace))
        last = match.end()
    out.append(text[last:])
    return "".join(out)


class ErrorScrubber:
    def __init__(self, patterns: list[tuple[re.Pattern[str], str]]) -> None:
        if not patterns:
            raise ScrubError
        self._patterns = patterns

    def shared(self, value: str) -> str:
        """Only the shared patterns, as the log pipeline masks a line."""
        out = value
        for regex, replace in self._patterns:
            out = _mask_group(out, regex, replace)
        return out

    def text(self, value: str) -> str:
        """The shared patterns, then the reporter's own rules; cut to 500 characters."""
        out = mask_names(self.shared(value))
        out = _PATH.sub("[path]", _FILE_NAME.sub("[file]", out))
        for regex, replace in _OWN_RULES:
            out = regex.sub(replace, out)
        return out[:MAX_TEXT] + "..." if len(out) > MAX_TEXT else out

    def extras(self, values: Mapping[str, Any]) -> dict[str, str | int | float | bool]:
        """Scalar extras only (at most 20), keys and strings scrubbed; the rest is left out."""
        out: dict[str, str | int | float | bool] = {}
        for key, value in list(values.items())[:MAX_EXTRA_KEYS]:
            if isinstance(value, str):
                out[self.text(str(key))] = self.text(value)
            elif isinstance(value, bool | int) or (isinstance(value, float) and isfinite(value)):
                out[self.text(str(key))] = value
        return out

    def _tag(self, key: str, value: str) -> str:
        """A route is a code template (``/v1/files/{file_id}``): only the shared patterns apply."""
        return self.shared(value)[:MAX_TEXT] if key == "route" else self.text(value)

    def leaks(self, serialised: str) -> bool:
        return any(regex.search(serialised) for regex, _ in self._patterns)

    def event(self, event: dict[str, Any]) -> str | None:
        """The body to send, or None when scrubbing failed or anything still matches."""
        try:
            scrubbed = dict(event)
            scrubbed["tags"] = {k: self._tag(k, str(v)) for k, v in event["tags"].items()}
            scrubbed["exception"] = {
                "values": [
                    {**v, "type": self.text(v["type"]), "value": self.text(v["value"])}
                    for v in event["exception"]["values"]
                ]
            }
            scrubbed["extra"] = self.extras(event.get("extra", {}))
            body = json.dumps(scrubbed, ensure_ascii=False)
            return None if self.leaks(body) else body
        except Exception:
            return None
