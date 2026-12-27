"""Template-rule sorting of one document's text (AF12): kind, fields and confidence.

Deterministic, no model: the confidence of a document type is the weight of its keywords found, of
its
fields found and checksum-valid, and of the firm's own keywords, less the weight of its negatives,
over
the type's target (``rules/<CC>/v<N>.yaml``). A kind is given only when the best type reaches the
threshold and leads the best type of another kind by the margin; an invoice also needs its
direction,
known from the client's own identifiers. Anything else is left for a person, with the best guess.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from functools import lru_cache
from typing import Any

from docscan.pipeline.adapters import ScannerAdapter, current_adapter
from docscan.pipeline.iban import is_valid_iban, normalise_iban

from .rules import DocTypeRule, FieldRule, Keyword, RuleSet, parse_rules, rules_path

NO_SIGNAL = 0.25  # below this the best guess is not worth showing a person
ACCEPTED, BELOW_THRESHOLD, AMBIGUOUS, DIRECTION_UNKNOWN, NO_TEXT = (
    "accepted",
    "below_threshold",
    "ambiguous",
    "direction_unknown",
    "no_text",
)
FIRM_RULE = "firm_rule"  # the doc type of a kind only the firm's own keywords can give


@dataclass(frozen=True)
class FirmKeyword:
    """A phrase a person taught for a kind (no model: it is one more weighted keyword)."""

    kind: str
    text: str
    weight: float | None = None


@dataclass(frozen=True)
class SortResult:
    kind: str | None
    doc_type: str | None  # the best guess, also when it was not accepted
    confidence: float
    reason: str
    rules_version: str
    fields: dict[str, str] = field(default_factory=dict)
    verified: tuple[str, ...] = ()  # fields whose checksum passed
    layout: str | None = None
    candidates: tuple[tuple[str, float], ...] = ()

    @property
    def accepted(self) -> bool:
        return self.reason == ACCEPTED and self.kind is not None


@dataclass(frozen=True)
class TextView:
    lowered: str  # what values are read from
    folded: str  # what rules run on; same length, so a span of one is a span of the other
    top: str


@dataclass
class Extracted:
    fields: dict[str, str] = field(default_factory=dict)
    verified: list[str] = field(default_factory=list)
    evidence: float = 0.0


def load_rule_set(adapter: ScannerAdapter, kinds: frozenset[str]) -> RuleSet:
    path = rules_path(adapter.country)
    return parse_rules(path.read_text(encoding="utf-8"), adapter.fold_text, kinds)


@lru_cache(maxsize=4)
def _cached_rules(country: str, kinds: frozenset[str]) -> RuleSet:
    return load_rule_set(current_adapter(), kinds)


def default_rule_set(kinds: frozenset[str]) -> RuleSet:
    return _cached_rules(current_adapter().country, kinds)


def make_view(text: str, adapter: ScannerAdapter, top_lines: int) -> TextView:
    lowered = unicode_lower(text)
    folded = adapter.fold_text(lowered)
    if len(folded) != len(lowered):  # a fold that is not 1:1 cannot give spans
        folded = lowered
    lines = [ln for ln in folded.splitlines() if ln.strip()]
    return TextView(lowered, folded, "\n".join(lines[:top_lines]))


def unicode_lower(text: str) -> str:
    out = text.lower()
    return out if len(out) == len(text) else text


def _hit_weight(keywords: Iterable[Keyword], view: TextView) -> tuple[float, list[Keyword]]:
    hits = [k for k in keywords if k.pattern.search(view.top if k.top_only else view.folded)]
    return sum(k.weight for k in hits), hits


class FieldReader:
    """Reads and validates the fields of one document type from a text view."""

    def __init__(self, adapter: ScannerAdapter, rules: RuleSet):
        self.adapter, self.rules = adapter, rules

    def read(self, rule: DocTypeRule, view: TextView) -> Extracted:
        out = Extracted()
        for fr in rule.fields:
            found = self._first(fr, view)
            if found is None:
                continue
            values, verified = found
            out.fields.update(values)
            if verified:
                out.verified.extend(values)
            out.evidence += fr.evidence
        self._derive_period(out)
        return out

    def _first(self, fr: FieldRule, view: TextView) -> tuple[dict[str, str], bool] | None:
        for pattern in fr.patterns:
            match = pattern.search(view.folded)
            if match is None:
                continue
            raws = [
                view.lowered[match.start(i) : match.end(i)] for i in range(1, pattern.groups + 1)
            ]
            got = self._convert(fr, raws)
            if got is not None:
                return got
        return None

    def _convert(self, fr: FieldRule, raws: list[str]) -> tuple[dict[str, str], bool] | None:
        kind, name = fr.type, fr.name
        if kind == "text":
            return {name: raws[0].strip().upper()}, False
        if kind == "date":
            iso = self._date(raws[0])
            return ({name: iso}, False) if iso else None
        if kind == "amount":
            amount = self.adapter.parse_number(raws[0])
            return ({name: amount}, False) if amount else None
        if kind == "eik":
            eik = self._eik(raws[0])
            return ({name: eik}, True) if eik else None
        if kind == "iban":
            iban = self._iban(raws[0])
            return ({name: iban}, True) if iban else None
        if kind == "month_year":
            period = self._month_year(raws[0], raws[1])
            return ({name: period}, False) if period else None
        first, last = self._date(raws[0]), self._date(raws[1])
        if first and last and first <= last:
            return {fr.names[0]: first, fr.names[1]: last}, False
        return None

    def _date(self, raw: str) -> str | None:
        iso, valid = self.adapter.parse_date(raw)
        return iso if valid else None

    def _eik(self, raw: str) -> str | None:
        rule = self.adapter.identifiers.get("eik")
        if rule is None:
            return None
        repaired = self.adapter.repair_digits(raw, rule.validate)
        return repaired.value if repaired.valid else None

    def _iban(self, raw: str) -> str | None:
        value = normalise_iban(raw)
        if is_valid_iban(value):
            return value
        return self.adapter.repair_iban(value)

    def _month_year(self, month: str, year: str) -> str | None:
        number = (
            int(month) if month.isdigit() else self.rules.months.get(self.adapter.fold_text(month))
        )
        if number is None or not 1 <= number <= 12 or not year.isdigit():
            return None
        return f"{int(year):04d}-{number:02d}"

    @staticmethod
    def _derive_period(out: Extracted) -> None:
        first, last = out.fields.get("period_from"), out.fields.get("period_to")
        if first and last and "period" not in out.fields and first[:7] == last[:7]:
            out.fields["period"] = first[:7]


@dataclass(frozen=True)
class Candidate:
    doc_type: str
    kinds: tuple[str, ...]
    confidence: float
    extracted: Extracted
    layout: str | None = None
    general: bool = False
    firm_kind: str | None = None  # a kind the firm's own keywords pointed to


class FirmSorter:
    """``sort(text, ...)`` for one scanner adapter and one rule set."""

    def __init__(self, adapter: ScannerAdapter, rules: RuleSet):
        self.adapter, self.rules = adapter, rules
        self.reader = FieldReader(adapter, rules)

    def sort(
        self,
        text: str,
        firm_keywords: Iterable[FirmKeyword] = (),
        own_identifiers: Iterable[str] = (),
    ) -> SortResult:
        rules = self.rules
        view = make_view(text, self.adapter, rules.top_lines)
        if len(view.folded.split()) < rules.min_words:
            return SortResult(None, None, 0.0, NO_TEXT, rules.label)
        firm = self._firm_hits(view, list(firm_keywords))
        candidates = [self._candidate(r, view, firm) for r in rules.doc_types]
        candidates += self._firm_only(firm)
        candidates.sort(key=lambda c: (-c.confidence, c.general, c.doc_type))
        return self._decide(candidates, set(own_identifiers))

    # ---------------------------------------------------------------- scoring
    def _firm_hits(self, view: TextView, keywords: list[FirmKeyword]) -> dict[str, float]:
        """Weight of the firm's keywords found, per kind."""
        weights: dict[str, float] = {}
        for k in keywords:
            phrase = self.adapter.fold_text(unicode_lower(k.text)).split()
            if not phrase:
                continue
            pattern = re.compile(r"(?<!\w)" + r"\s+".join(re.escape(w) for w in phrase) + r"(?!\w)")
            if pattern.search(view.folded):
                weight = self.rules.firm_keyword_weight if k.weight is None else k.weight
                weights[k.kind] = weights.get(k.kind, 0.0) + weight
        return weights

    def _candidate(self, rule: DocTypeRule, view: TextView, firm: dict[str, float]) -> Candidate:
        positive, _ = _hit_weight(rule.keywords, view)
        negative, _ = _hit_weight(rule.negatives, view)
        extracted = self.reader.read(rule, view)
        layout = next((lay.id for lay in rule.layouts if lay.cues.search(view.folded)), None)
        firm_kind = max((k for k in rule.kinds if k in firm), key=lambda k: firm[k], default=None)
        weight = positive + extracted.evidence + sum(firm.get(k, 0.0) for k in rule.kinds)
        if layout is not None:
            weight += rule.layout_weight
        confidence = max(0.0, min(1.0, (weight - negative) / rule.target))
        return Candidate(
            rule.doc_type,
            rule.kinds,
            round(confidence, 3),
            extracted,
            layout,
            rule.general,
            firm_kind,
        )

    def _firm_only(self, firm: dict[str, float]) -> list[Candidate]:
        covered = {k for r in self.rules.doc_types for k in r.kinds} - self.rules.open_kinds
        return [
            Candidate(
                FIRM_RULE, (kind,), round(min(1.0, w / self.rules.firm_target), 3), Extracted()
            )
            for kind, w in sorted(firm.items())
            if kind not in covered
        ]

    # ---------------------------------------------------------------- decision
    def _decide(self, candidates: list[Candidate], own: set[str]) -> SortResult:
        best = candidates[0]
        label = self.rules.label
        shown = tuple((c.doc_type, c.confidence) for c in candidates if c.confidence > 0)[:4]
        if best.confidence < NO_SIGNAL:
            return SortResult(None, None, best.confidence, BELOW_THRESHOLD, label, candidates=shown)
        return replace(self._answer(best, candidates, own), candidates=shown)

    def _answer(self, best: Candidate, candidates: list[Candidate], own: set[str]) -> SortResult:
        if best.confidence < self.rules.threshold:
            return self._result(best, BELOW_THRESHOLD, None)
        rival = next((c for c in candidates[1:] if c.kinds != best.kinds), None)
        if rival is not None and best.confidence - rival.confidence < self.rules.margin:
            return self._result(best, AMBIGUOUS, None)
        kind = best.kinds[0] if len(best.kinds) == 1 else self._direction(best, own)
        return self._result(best, ACCEPTED if kind else DIRECTION_UNKNOWN, kind)

    def _result(self, best: Candidate, reason: str, kind: str | None) -> SortResult:
        ex = best.extracted
        return SortResult(
            kind,
            best.doc_type,
            best.confidence,
            reason,
            self.rules.label,
            dict(ex.fields),
            tuple(ex.verified),
            best.layout,
        )

    @staticmethod
    def _direction(best: Candidate, own: set[str]) -> str | None:
        """Sales or purchase: the firm's keyword, else whose identifier the client's own is."""
        if best.firm_kind is not None:
            return best.firm_kind
        fields = best.extracted.fields
        if fields.get("issuer_eik") in own:
            return "sales_invoices"
        if fields.get("recipient_eik") in own:
            return "purchase_invoices"
        return None


def build_sorter(kinds: frozenset[str], adapter: ScannerAdapter | None = None) -> FirmSorter:
    adapter = adapter or current_adapter()
    rules = (
        default_rule_set(kinds) if adapter is current_adapter() else load_rule_set(adapter, kinds)
    )
    return FirmSorter(adapter, rules)


def to_json(result: SortResult) -> dict[str, Any]:
    """What is stored and returned: the guess, the confidence, the fields read and which were
    verified."""
    return {
        "docType": result.doc_type,
        "confidence": result.confidence,
        "reason": result.reason,
        "rulesVersion": result.rules_version,
        "fields": dict(result.fields),
        "verified": list(result.verified),
        "layout": result.layout,
    }
