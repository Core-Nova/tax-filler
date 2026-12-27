"""Feature flags (flags/README.md): the flag client this service reads its flags through.

A port of the evaluation in libs/flags (``FlagEvaluator``) and packages/flags (``evaluate``);
flags/test-vectors.json is run against it too. ``CODE_DEFAULTS`` holds the registry default of
every flag this service reads (a test compares it with flags/registry.yaml). A ``FlagStore``
evaluates against the last admin-service snapshot it was given (``replace``) and the code
defaults before the first one, so a missing admin-service never turns a flag on. The environment's
``DOCUMENT_FLAGS_ENABLED`` list (``enable``) is a floor: those flags stay on for everyone whatever
a snapshot says. Fetching the snapshot is ``docscan.events.flag_refresh``.
"""

from __future__ import annotations

import hashlib
import threading
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any, Protocol

BUCKETS = 100

# The flags document-service reads, with their registry defaults.
FIRM_FILES = "firm.files"
FIRM_DOCUMENT_SORTING = "firm.document_sorting"  # AF12; targeting key is the firm
FIRM_BANK_IMPORT = "firm.bank_import"  # AF41; targeting key is the firm
FIRM_BOOKKEEPING_BRIDGES = "firm.bookkeeping_bridges"  # AF41 phase 2; targeting key is the firm
FIRM_JOURNAL_IMPORT = "firm.journal_import"  # AF41, needs the two above; targeting key is the firm
FIRM_BIN_PURGE = "firm.bin_purge"  # AF11; targeting key is the firm
FIRM_DATA_PROTECTION = "firm.data_protection"  # AF28; targeting key is the firm
FIRM_EXPORT = "firm.firm_export"  # AF27, needs firm.files; targeting key is the firm
BARCODES = "document.barcodes"  # K09; targeting key is the document id
MALWARE_SCAN = "document.malware_scan"  # P08; targeting key is the document or firm file id
TAXPAYER_ACCESS = "accountant.taxpayer_access"  # AC01; targeting key is the taxpayer (sub)
TAXPAYER_KEYS = "privacy.taxpayer_keys"  # AC09; targeting key is the taxpayer
ERROR_REPORTING = "ops.error_reporting"  # OP01; no subject (process-wide), needs ERROR_TRACKING_DSN
BROKER_CSV = "documents.broker_csv"  # K19; targeting key is the taxpayer (sub)
RECOGNIZED_TEXT = "documents.recognized_text"  # K27; targeting key is the taxpayer (sub)
MORE_TYPES = "documents.more_types"  # TX06 to TX08; targeting key is the taxpayer (sub)
TYPE_REGISTRY = "documents.type_registry"  # TX05; targeting key is the firm, else the sub
CODE_DEFAULTS: dict[str, bool] = {
    FIRM_FILES: False,
    FIRM_DOCUMENT_SORTING: False,
    FIRM_BANK_IMPORT: False,
    FIRM_BOOKKEEPING_BRIDGES: False,
    FIRM_JOURNAL_IMPORT: False,
    FIRM_BIN_PURGE: False,
    FIRM_DATA_PROTECTION: False,
    FIRM_EXPORT: False,
    BARCODES: False,
    MALWARE_SCAN: False,
    TAXPAYER_ACCESS: False,
    TAXPAYER_KEYS: False,
    ERROR_REPORTING: False,
    BROKER_CSV: False,
    RECOGNIZED_TEXT: True,
    MORE_TYPES: False,
    TYPE_REGISTRY: False,
}


@dataclass(frozen=True)
class FlagRule:
    """Targeting of one flag in one environment (contract of admin-service's snapshot)."""

    everyone: bool = False
    percentage: int | None = None
    allow_list: frozenset[str] = frozenset()
    roles: frozenset[str] = frozenset()


def bucket(flag_key: str, subject: str) -> int:
    """First four bytes of sha256("flagKey:subject"), unsigned big-endian, modulo 100."""
    digest = hashlib.sha256(f"{flag_key}:{subject}".encode()).digest()
    return int.from_bytes(digest[:4], "big") % BUCKETS


def matches(flag_key: str, rule: FlagRule, subject: str | None, roles: Iterable[str]) -> bool:
    """Everyone, the allow list, a role, or a bucket below the percentage."""
    in_rollout = (
        rule.percentage is not None
        and subject is not None
        and bucket(flag_key, subject) < rule.percentage
    )
    return (
        rule.everyone
        or (subject is not None and subject in rule.allow_list)
        or any(role in rule.roles for role in roles)
        or in_rollout
    )


def evaluate(
    flag_key: str,
    default: bool,
    rule: FlagRule | None,
    subject: str | None,
    roles: Iterable[str] = (),
) -> bool:
    """A boolean flag: the default without a rule; with one, on exactly when the subject matches."""
    if rule is None:
        return default
    return matches(flag_key, rule, subject, roles)


def _strings(value: Any) -> frozenset[str]:
    if not isinstance(value, list):
        return frozenset()
    return frozenset(v for v in value if isinstance(v, str))


def _is_boolean(entry: Mapping[str, Any]) -> bool:
    """A snapshot entry without a ``type`` is read as boolean (this service has no other kind)."""
    return bool(entry.get("type", "boolean") == "boolean")


def parse_rule(raw: Any) -> FlagRule | None:
    """A snapshot rule (``everyone``, ``percentage``, ``allowList``, ``roles``); None if absent."""
    if not isinstance(raw, Mapping):
        return None
    percentage = raw.get("percentage")
    whole = isinstance(percentage, int) and not isinstance(percentage, bool)
    return FlagRule(
        everyone=raw.get("everyone") is True,
        percentage=percentage if whole else None,
        allow_list=_strings(raw.get("allowList")),
        roles=_strings(raw.get("roles")),
    )


class FlagClient(Protocol):
    """How code asks for a flag; the targeting key is the subject (for the firm flags: the firm)."""

    def enabled(self, key: str, subject: str | None, roles: Iterable[str] = ()) -> bool: ...


class FlagStore:
    """The snapshot being evaluated; thread-safe (requests run in worker threads)."""

    def __init__(self, defaults: Mapping[str, bool] | None = None):
        self._defaults = dict(CODE_DEFAULTS if defaults is None else defaults)
        self._rules: dict[str, FlagRule | None] = {}
        self._env_on: frozenset[str] = frozenset()
        self._lock = threading.Lock()

    def enable(self, keys: Iterable[str]) -> list[str]:
        """Turns the listed flags on for everyone (an environment's ``DOCUMENT_FLAGS_ENABLED``).

        Only flags this service reads are accepted; any other key is ignored (as the Kotlin services
        ignore keys that are not in the registry) and returned, so the caller can log it. Replaces
        earlier rules.
        """
        wanted = [k.strip() for k in keys if k.strip()]
        known = [k for k in wanted if k in self._defaults]
        with self._lock:
            self._env_on = frozenset(known)
            self._rules = {k: FlagRule(everyone=True) for k in known}
        return [k for k in wanted if k not in self._defaults]

    def replace(self, snapshot: Mapping[str, Any]) -> None:
        """Swaps in admin-service's snapshot (``{"flags": [{"key", "rule"}...]}``).

        Only boolean flags this service reads are taken; any other entry is ignored. The flags the
        environment turned on (``enable``) stay on for everyone.
        """
        flags = snapshot.get("flags")
        rules: dict[str, FlagRule | None] = {
            str(f["key"]): parse_rule(f.get("rule"))
            for f in (flags if isinstance(flags, list) else [])
            if isinstance(f, Mapping) and str(f.get("key")) in self._defaults and _is_boolean(f)
        }
        with self._lock:
            rules.update({k: FlagRule(everyone=True) for k in self._env_on})
            self._rules = rules

    def set_rule(self, key: str, rule: FlagRule | None) -> None:
        """One override (tests and local runs)."""
        with self._lock:
            self._rules = {**self._rules, key: rule}

    def enabled(self, key: str, subject: str | None, roles: Iterable[str] = ()) -> bool:
        with self._lock:
            rule = self._rules.get(key)
        return evaluate(key, self._defaults.get(key, False), rule, subject, roles)
