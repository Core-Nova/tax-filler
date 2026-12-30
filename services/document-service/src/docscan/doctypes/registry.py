"""The document-type registry of one country (``registry/<CC>/v<N>.yaml``) as immutable objects.

``parse`` refuses a file with a missing text, an unknown group, kind, retention or state, a repeated
key or an alias that is a type of its own, so a wrong registry stops the service at start instead of
reaching a screen. Engineering reference, not legal advice: a type or period marked ``verify`` has
not been confirmed against the official form or the act.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Mapping
from dataclasses import dataclass, field
from functools import partial
from pathlib import Path
from typing import Any, Self

import yaml

REGISTRY_DIR = Path(__file__).resolve().parent / "registry"
LANGUAGES = ("bg", "en")
USES = ("data", "evidence")
SENSITIVITIES = ("business", "personal", "third_party", "special")
STATES = ("scanned", "typed", "sorted", "listed")
CONSENTS = ("health_data",)  # consent purposes of identity-service
MAX_HELP = 200  # characters: the help is one or two short sentences
_KEY = re.compile(r"^[a-z][a-z0-9_]*$")


class RegistryError(ValueError):
    """The registry file is malformed; the message names the entry."""

    @classmethod
    def section(cls, name: str) -> Self:
        return cls(f"{name} is required")

    @classmethod
    def bad(cls, where: object, what: str) -> Self:
        return cls(f"{where}: {what}")


@dataclass(frozen=True)
class Retention:
    """Full calendar years after the end of the document's year; ``years`` None: not modelled."""

    key: str
    years: int | None
    verify: bool
    basis: tuple[str, ...]


@dataclass(frozen=True)
class Feeds:
    services: tuple[str, ...] = ()  # keys of the country's service catalogue
    forms: tuple[str, ...] = ()  # form and appendix, e.g. "2001-3"


@dataclass(frozen=True)
class DocType:
    key: str
    title: Mapping[str, str]
    help: Mapping[str, str]
    group: str
    use: str
    sensitivity: str
    retention: Retention
    kinds: tuple[str, ...]  # the firm file's folders, the usual one first
    state: str
    feeds: Feeds = field(default_factory=Feeds)
    verify: bool = False
    aliases: tuple[str, ...] = ()
    consent: str | None = None  # kept on a person's return only with this consent


@dataclass(frozen=True)
class DocTypeRegistry:
    country: str
    version: int
    groups: tuple[tuple[str, Mapping[str, str]], ...] = ()  # (key, title) in display order
    types: tuple[DocType, ...] = ()

    def get(self, key: str) -> DocType | None:
        """The type of this key or alias (the sorter's ``payroll_sheet`` is ``payroll``)."""
        return next((t for t in self.types if key == t.key or key in t.aliases), None)

    def select(self, group: str | None = None, kind: str | None = None) -> list[DocType]:
        return [
            t
            for t in self.types
            if (group is None or t.group == group) and (kind is None or kind in t.kinds)
        ]


def _choice(raw: Mapping[str, Any], name: str, allowed: Collection[str], where: str) -> str:
    value = raw.get(name)
    if not isinstance(value, str) or value not in allowed:
        raise RegistryError.bad(where, f"{name} must be one of {', '.join(allowed)}")
    return value


def _texts(raw: Any, where: str, limit: int = MAX_HELP) -> dict[str, str]:
    """Both languages, trimmed, not empty and not longer than ``limit``."""
    if not isinstance(raw, dict) or set(raw) != set(LANGUAGES):
        raise RegistryError.bad(where, f"needs exactly the languages {', '.join(LANGUAGES)}")
    texts = {lang: str(raw[lang]).strip() for lang in LANGUAGES}
    if any(not text or len(text) > limit for text in texts.values()):
        raise RegistryError.bad(where, f"a text is empty or longer than {limit}")
    return texts


def _keys(raw: Any, where: str, pattern: re.Pattern[str] = _KEY) -> tuple[str, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list) or any(not pattern.match(str(k)) for k in raw):
        raise RegistryError.bad(where, "must be a list of keys")
    if len(set(raw)) != len(raw):
        raise RegistryError.bad(where, "has a repeated key")
    return tuple(str(k) for k in raw)


def _retention(key: str, raw: Any) -> Retention:
    where = f"retentions.{key}"
    if not isinstance(raw, dict) or "years" not in raw:
        raise RegistryError.bad(where, "years is required (null when no period is modelled)")
    years = raw["years"]
    if years is not None and (
        not isinstance(years, int) or isinstance(years, bool) or not 1 <= years <= 100
    ):
        raise RegistryError.bad(where, "years must be 1 to 100 or null")
    basis = tuple(str(b) for b in raw.get("basis") or ())
    return Retention(key, years, bool(raw.get("verify", True)), basis)


def _groups(raw: Any) -> tuple[tuple[str, dict[str, str]], ...]:
    if not isinstance(raw, list) or not raw:
        raise RegistryError.section("groups")
    groups = [(str(g.get("key")), _texts(g.get("title"), f"groups.{g.get('key')}")) for g in raw]
    if len({key for key, _ in groups}) != len(groups):
        raise RegistryError.bad("groups", "has a repeated key")
    return tuple(groups)


@dataclass(frozen=True)
class _Vocabulary:
    """What an entry may refer to."""

    groups: tuple[str, ...]
    retentions: Mapping[str, Retention]
    kinds: frozenset[str]


def _doc_type(vocabulary: _Vocabulary, raw: Any) -> DocType:
    key = str(raw.get("docType")) if isinstance(raw, dict) else ""
    if not _KEY.match(key):
        raise RegistryError.bad("types", "docType must be a snake_case key")
    kinds = _keys(raw.get("kinds"), f"{key}.kinds")
    if not kinds or not set(kinds) <= vocabulary.kinds:
        raise RegistryError.bad(key, f"kinds must be from {', '.join(sorted(vocabulary.kinds))}")
    feeds = raw.get("feeds") or {}
    return DocType(
        key=key,
        title=_texts(raw.get("title"), f"{key}.title"),
        help=_texts(raw.get("help"), f"{key}.help"),
        group=_choice(raw, "group", vocabulary.groups, key),
        use=_choice(raw, "use", USES, key),
        sensitivity=_choice(raw, "sensitivity", SENSITIVITIES, key),
        retention=vocabulary.retentions[_choice(raw, "retention", vocabulary.retentions, key)],
        kinds=kinds,
        state=_choice(raw, "state", STATES, key),
        feeds=Feeds(
            _keys(feeds.get("services"), f"{key}.feeds.services"),
            _keys(
                feeds.get("forms"), f"{key}.feeds.forms", re.compile(r"^[0-9a-z]+(-[0-9a-z]+)?$")
            ),
        ),
        verify=bool(raw.get("verify", False)),
        aliases=_keys(raw.get("aliases"), f"{key}.aliases"),
        consent=_choice(raw, "consent", CONSENTS, key) if "consent" in raw else None,
    )


def parse(text: str, country: str, kinds: Collection[str]) -> DocTypeRegistry:
    """The registry in ``text``; ``kinds`` are the folders a firm file can have."""
    raw: Any = yaml.safe_load(text)
    if not isinstance(raw, dict) or not isinstance(raw.get("types"), list):
        raise RegistryError.section("types")
    if not isinstance(raw.get("retentions"), dict):
        raise RegistryError.section("retentions")
    if raw.get("country") != country:
        raise RegistryError.bad("country", f"must be {country}")
    groups = _groups(raw.get("groups"))
    retentions = {str(k): _retention(str(k), v) for k, v in raw["retentions"].items()}
    vocabulary = _Vocabulary(tuple(key for key, _ in groups), retentions, frozenset(kinds))
    types = tuple(map(partial(_doc_type, vocabulary), raw["types"]))
    names = [name for t in types for name in (t.key, *t.aliases)]
    repeated = sorted({name for name in names if names.count(name) > 1})
    if repeated:
        raise RegistryError.bad("types", f"repeated: {', '.join(repeated)}")
    return DocTypeRegistry(country, int(raw.get("version", 1)), groups, types)


def load_registry(country: str, kinds: Collection[str]) -> DocTypeRegistry:
    """The highest ``registry/<CC>/v<N>.yaml``; a country without a file has an empty registry."""
    code = country.upper()
    files = sorted((REGISTRY_DIR / code).glob("v*.yaml"), key=lambda p: int(p.stem[1:]))
    if not files:
        return DocTypeRegistry(code, 0)
    return parse(files[-1].read_text(encoding="utf-8"), code, kinds)


def types_with_consent(consent: str, kinds: Collection[str]) -> frozenset[str]:
    """The keys and aliases of the types kept only with ``consent``, in the registries of every
    country: a worker of one country also handles the events of another country's returns."""
    countries = [d.name for d in REGISTRY_DIR.iterdir() if d.is_dir()]
    types = [t for country in countries for t in load_registry(country, kinds).types]
    return frozenset(name for t in types if t.consent == consent for name in (t.key, *t.aliases))
