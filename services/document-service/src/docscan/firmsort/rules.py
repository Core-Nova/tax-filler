"""The template rules of firm document sorting (AF12): a declarative, versioned YAML file per
country
(``rules/<CC>/v<N>.yaml``) loaded into immutable rule objects.

Phrases and patterns are folded like the text they run on (lower case, then the adapter's lookalike
folding), so a rule is written once in Cyrillic and also matches OCR output that mixes in Latin
lookalikes. Loading refuses a rule file that breaks the schema, so a bad edit fails a test, not a
scan.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from functools import partial
from pathlib import Path
from typing import Any, Self

import yaml

RULES_DIR = Path(__file__).resolve().parent / "rules"
FIELD_TYPES = frozenset({"text", "date", "amount", "eik", "iban", "month_year", "date_range"})
# What the sorting keeps of a document: only what filing needs (and the checksums say were read
# right).
ALLOWED_FIELDS = frozenset(
    {"number", "date", "issuer_eik", "recipient_eik", "amount", "period", "period_from",
     "period_to", "iban", "opening_balance", "closing_balance", "bank"}
)  # fmt: skip
_MACRO = re.compile(r"\{([a-z_]+)\}")
_FLAGS = re.MULTILINE


class RulesError(ValueError):
    """The rule file is not valid."""

    @classmethod
    def empty_phrase(cls) -> Self:
        return cls("an empty phrase")

    @classmethod
    def keyword_without_any(cls, item: object) -> Self:
        return cls(f"a keyword needs 'any': {item!r}")

    @classmethod
    def keyword_weight(cls) -> Self:
        return cls("a keyword weight is positive")

    @classmethod
    def unknown_field_type(cls, ftype: object) -> Self:
        return cls(f"unknown field type {ftype!r}")

    @classmethod
    def field_not_needed(cls, name: object) -> Self:
        return cls(f"field {name!r} is not one filing needs")

    @classmethod
    def field_pattern(cls, name: object, exc: Exception) -> Self:
        return cls(f"field {name}: {exc}")

    @classmethod
    def no_doc_types(cls) -> Self:
        return cls("a rule file has a doc_types mapping")

    @classmethod
    def unknown_kinds(cls, doc_type: object, unknown: set[str]) -> Self:
        return cls(f"{doc_type}: unknown kinds {sorted(unknown)}")

    @classmethod
    def target_not_positive(cls, doc_type: object) -> Self:
        return cls(f"{doc_type}: target is positive")

    @classmethod
    def no_rules_for_country(cls, country: str) -> Self:
        return cls(f"no sorting rules for country {country!r}")


@dataclass(frozen=True)
class Keyword:
    pattern: re.Pattern[str]
    weight: float
    top_only: bool


@dataclass(frozen=True)
class FieldRule:
    name: str
    type: str
    patterns: tuple[re.Pattern[str], ...]
    evidence: float = 0.0
    names: tuple[str, ...] = ()  # date_range: the two fields it fills


@dataclass(frozen=True)
class Layout:
    id: str
    cues: re.Pattern[str]


@dataclass(frozen=True)
class DocTypeRule:
    doc_type: str
    kinds: tuple[str, ...]
    target: float
    keywords: tuple[Keyword, ...]
    negatives: tuple[Keyword, ...]
    fields: tuple[FieldRule, ...]
    layouts: tuple[Layout, ...] = ()
    layout_weight: float = 0.0
    general: bool = False  # on a tie a narrower rule of the same score wins


@dataclass(frozen=True)
class RuleSet:
    country: str
    version: int
    threshold: float
    margin: float
    min_words: int
    top_lines: int
    firm_keyword_weight: float
    firm_target: float
    months: Mapping[str, int]
    open_kinds: frozenset[str]  # a firm's own keyword gives them alone, whatever rules exist
    doc_types: tuple[DocTypeRule, ...]

    @property
    def label(self) -> str:
        """Stored with every result: the country and the version of the rules that decided."""
        return f"{self.country}-{self.version}"


def phrase_pattern(phrases: list[str], fold: Callable[[str], str], exact: bool) -> re.Pattern[str]:
    """One pattern for several phrases: words joined by any whitespace, a word boundary on the left
    (so a phrase also matches its inflections) and on the right when ``exact``."""
    alternatives = []
    for phrase in phrases:
        words = fold(phrase.lower()).split()
        if not words:
            raise RulesError.empty_phrase()
        alternatives.append(r"\s+".join(re.escape(w) for w in words))
    tail = r"(?!\w)" if exact else ""
    return re.compile(r"(?<!\w)(?:" + "|".join(alternatives) + ")" + tail)


def _keywords(raw: Any, fold: Callable[[str], str]) -> tuple[Keyword, ...]:
    out = []
    for item in raw or []:
        phrases = item.get("any")
        if not isinstance(phrases, list) or not phrases:
            raise RulesError.keyword_without_any(item)
        weight = float(item["weight"])
        if weight <= 0:
            raise RulesError.keyword_weight()
        pattern = phrase_pattern(phrases, fold, bool(item.get("exact")))
        out.append(Keyword(pattern, weight, item.get("zone", "any") == "top"))
    return tuple(out)


def _macro(macros: Mapping[str, str], match: re.Match[str]) -> str:
    return macros.get(match.group(1), match.group(0))


def _expand(pattern: str, macros: Mapping[str, str]) -> str:
    return _MACRO.sub(partial(_macro, macros), pattern)


def _field(raw: dict[str, Any], macros: Mapping[str, str], fold: Callable[[str], str]) -> FieldRule:
    ftype = raw.get("type")
    if ftype not in FIELD_TYPES:
        raise RulesError.unknown_field_type(ftype)
    names = tuple(raw.get("names") or ())
    produced = names if ftype == "date_range" else (raw["name"],)
    for name in produced:
        if name not in ALLOWED_FIELDS:
            raise RulesError.field_not_needed(name)
    try:
        patterns = tuple(re.compile(fold(_expand(p, macros)), _FLAGS) for p in raw["patterns"])
    except re.error as exc:
        raise RulesError.field_pattern(raw["name"], exc) from exc
    return FieldRule(raw["name"], ftype, patterns, float(raw.get("evidence", 0)), names)


def _doc_type(
    key: str, raw: dict[str, Any], macros: Mapping[str, str], fold: Callable[[str], str]
) -> DocTypeRule:
    layouts = tuple(
        Layout(item["id"], phrase_pattern(item["cues"], fold, False))
        for item in raw.get("layouts", [])
    )
    return DocTypeRule(
        doc_type=key,
        kinds=tuple(raw["kinds"]),
        target=float(raw["target"]),
        keywords=_keywords(raw.get("keywords"), fold),
        negatives=_keywords(raw.get("negatives"), fold),
        fields=tuple(_field(f, macros, fold) for f in raw.get("fields", [])),
        layouts=layouts,
        layout_weight=float(raw.get("layout_weight", 0)),
        general=bool(raw.get("general")),
    )


def parse_rules(text: str, fold: Callable[[str], str], kinds: frozenset[str]) -> RuleSet:
    """The rule set of a YAML document; ``kinds`` are the folder kinds a firm file may have."""
    raw = yaml.safe_load(text)
    if not isinstance(raw, dict) or not isinstance(raw.get("doc_types"), dict):
        raise RulesError.no_doc_types()
    macros = {k: str(v) for k, v in (raw.get("macros") or {}).items()}
    doc_types = tuple(_doc_type(k, v, macros, fold) for k, v in sorted(raw["doc_types"].items()))
    if strange := set(raw.get("open_kinds") or ()) - kinds:
        raise RulesError.unknown_kinds("open_kinds", strange)
    for rule in doc_types:
        unknown = set(rule.kinds) - kinds
        if unknown:
            raise RulesError.unknown_kinds(rule.doc_type, unknown)
        if rule.target <= 0:
            raise RulesError.target_not_positive(rule.doc_type)
    return RuleSet(
        country=str(raw["country"]).upper(),
        version=int(raw["version"]),
        threshold=float(raw["threshold"]),
        margin=float(raw["margin"]),
        min_words=int(raw["min_words"]),
        top_lines=int(raw["top_lines"]),
        firm_keyword_weight=float(raw["firm_keyword_weight"]),
        firm_target=float(raw["firm_target"]),
        open_kinds=frozenset(raw.get("open_kinds") or ()),
        months={fold(k.lower()): int(v) for k, v in (raw.get("months") or {}).items()},
        doc_types=doc_types,
    )


def rules_path(country: str, version: int | None = None) -> Path:
    """``rules/<CC>/v<N>.yaml``; the highest version when ``version`` is None."""
    folder = RULES_DIR / country.upper()
    if version is not None:
        return folder / f"v{version}.yaml"
    found = sorted(folder.glob("v*.yaml"), key=lambda p: int(p.stem[1:]))
    if not found:
        raise RulesError.no_rules_for_country(country)
    return found[-1]
