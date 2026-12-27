"""Per-field extraction: locate the anchor label, take the value from the declared region, apply
the pattern, parse by type, validate."""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from typing import Any

from docscan.pipeline.adapters import ScannerAdapter, current_adapter
from docscan.pipeline.fuzzy import Match, find_in_lines, normalise
from docscan.pipeline.iban import is_valid_iban, normalise_iban
from docscan.pipeline.templates import FieldSpec, OcrHints, Template
from docscan.pipeline.words import PageWords, Word, group_lines, union_bbox

# Confidence factors (multiplied into the OCR / text-layer confidence).
F_REPAIRED = 0.7
F_INVALID = 0.4
F_ODD_YEAR = 0.5
F_EMPTY_BOX = 0.85  # an unticked checkbox is "absence of a mark": never high confidence
VERIFIED_CAP = 0.89  # OCR values nothing independently confirms stay below the 0.9 line

# Thousands grouped by a space, a no-break space, a comma or a dot (CY21: an amount grouped by comma
# or dot, as English or German documents print it, was cut at its first group); the adapter's
# ``parse_number`` decides which mark is the decimal one.
MONEY_RE = re.compile(
    r"-?\d{1,3}(?:[  ,.]\d{3})+(?: ?[.,]\d{1,2})?(?!\d)|-?\d+(?: [.,]\d{2}(?!\d)|[.,]\d{1,2})?"
)
# Country-neutral defaults; identifier types and ``date`` come from the scanner adapter.
DEFAULT_PATTERNS: dict[str, re.Pattern[str]] = {
    "money": MONEY_RE,
    # one of the two check digits may have come back as a letter; the adapter's repair decides
    "iban": re.compile(r"\b[A-Z]{2}(?:\d{2}|[OISB]\d|\d[OISB])(?:\s?[A-Z0-9]{2,4}){3,8}\b"),
    "year": re.compile(r"\b(?:19|20)\d{2}\b"),
}
_BOX_RE = re.compile(r"[\[\(I|l]\s*([XxХх×✓✔☑]?)\s*[\]\)I|l]")
_NUMERIC_CHARS = frozenset("0123456789,.-/")

Reread = Callable[[int, tuple[float, float, float, float], OcrHints], list[Word]]
# Reads a check box from the page pixels left of its label (page, label bbox): True marked, False
# empty, None not found (docscan.pipeline.checkbox).
BoxReader = Callable[[int, tuple[float, float, float, float]], bool | None]
F_BOX_PIXELS = 0.85  # a box read from the pixels, not the text
# Identifier anchors: a long label whose № OCR reads as "Ne", "Me" or "Ke" and that loses a letter
# besides is over the template's edit budget; a value whose checksum passes may then sit after a
# label this many edits further off (per 10 normalised characters).
ID_ANCHOR_EXTRA_PER_10 = 1
ID_ANCHOR_MIN_LENGTH = 20
F_RELAXED_ANCHOR = 0.85
PERCENT_READINGS = ("0", "9", "90", "96", "95")  # "ДДС 20%" comes back as "ДДС 200" or "ДДС 2096"


@dataclass
class FieldResult:
    key: str
    type: str
    value: str | bool | None
    raw: str | None
    confidence: float
    page: int | None
    bbox: tuple[float, float, float, float] | None
    checks: list[dict[str, Any]] = field(default_factory=list)
    source: str | None = None  # "barcode" (K09); None for text-layer and OCR fields

    def to_dict(self) -> dict[str, Any]:
        out = {
            "key": self.key,
            "type": self.type,
            "value": self.value,
            "raw": self.raw,
            "confidence": self.confidence,
            "page": self.page,
            "bbox": list(self.bbox) if self.bbox else None,
            "checks": self.checks,
        }
        if self.source is not None:
            out["source"] = self.source
        return out


@dataclass
class ExtractResult:
    fields: dict[str, FieldResult]
    missing: list[str]
    missing_required: list[str]


@dataclass
class _Parsed:
    value: str | bool
    raw: str
    words: list[Word]
    factor: float = 1.0
    checks: list[dict[str, Any]] = field(default_factory=list)
    valid: bool = True  # False when a checksum/format validation failed
    repaired: bool = False


# --------------------------------------------------------------------------- region logic


def gap_filter(words: list[Word], max_gap: float) -> list[Word]:
    """Keep words from the start while consecutive gaps stay within ``max_gap`` (the first word
    may be arbitrarily far from the anchor)."""
    out: list[Word] = []
    for w in words:
        if out and w.x0 - out[-1].x1 > max_gap:
            break
        out.append(w)
    return out


def column_header(
    spec: FieldSpec, lines: list[list[Word]], before: int, max_distance: int = 2
) -> tuple[Word, ...] | None:
    """The first header of a grid field's column (reading order) on the lines above ``before``."""
    above = lines[:before]
    found = [m for phrase in spec.column for m in find_in_lines(above, phrase, max_distance)]
    if not found:
        return None
    return min(found, key=lambda m: (m.line, m.start)).words


def grid_words(
    spec: FieldSpec, lines: list[list[Word]], m: Match, max_distance: int = 2
) -> list[Word]:
    """The words of the row label's line under the column header (centre within max_gap)."""
    header = column_header(spec, lines, m.line, max_distance)
    if header is None:
        return []
    cx = sum(w.cx for w in header) / len(header)
    line = lines[m.line]
    return [
        w for i, w in enumerate(line) if not m.start <= i < m.end and abs(w.cx - cx) <= spec.max_gap
    ]


def region_words(
    spec: FieldSpec, lines: list[list[Word]], m: Match, max_distance: int = 2
) -> list[Word]:
    if spec.region == "grid":
        return grid_words(spec, lines, m, max_distance)
    line = lines[m.line]
    if spec.region == "right_of":
        after = list(line[m.end :])
        while after and not normalise(after[0].text):  # skip separators such as ':' or '(%):'
            after.pop(0)
        return gap_filter(after, spec.max_gap)
    if spec.region == "same_line":
        return [w for i, w in enumerate(line) if not m.start <= i < m.end]
    if spec.region == "above":  # the ``row``-th line over the anchor: a letterhead's name
        return gap_filter(lines[m.line - spec.row], spec.max_gap) if m.line >= spec.row else []
    return _words_under(spec, lines, m)


def _words_under(spec: FieldSpec, lines: list[list[Word]], m: Match) -> list[Word]:
    """The words of the ``spec.row``-th line under the anchor (``below``, ``table_cell``)."""
    ax0 = min(w.x0 for w in m.words)
    ax1 = max(w.x1 for w in m.words)
    acy = sum(w.cy for w in m.words) / len(m.words)
    ah = max(w.h for w in m.words)
    rows = 0
    for ln in lines[m.line + 1 :]:
        lcy = sum(w.cy for w in ln) / len(ln)
        if lcy <= acy + 0.3 * ah:
            continue
        if lcy - acy > 0.12 * spec.row or _ends_table(spec, ln):
            return []
        if spec.region == "below":
            cands = [w for w in ln if w.x0 >= ax0 - 0.03]
            cands = gap_filter(cands, spec.max_gap)
        else:  # table_cell: words overlapping the header's column
            cands = [w for w in ln if w.x1 >= ax0 - 0.02 and w.x0 <= ax1 + 0.02]
        if cands:
            rows += 1
            if rows == spec.row:
                return cands
    return []


def _ends_table(spec: FieldSpec, line: list[Word]) -> bool:
    return any(find_in_lines([line], phrase) for phrase in spec.until)


def anchor_slack(phrase: str) -> int:
    """Extra edits a long identifier anchor may take (ID_ANCHOR_EXTRA_PER_10)."""
    n = len(normalise(phrase))
    return n // 10 * ID_ANCHOR_EXTRA_PER_10 if n >= ID_ANCHOR_MIN_LENGTH else 0


def _readings(anchors: tuple[str, ...]) -> list[str]:
    """The labels, and for one that ends in a percent sign the ways OCR reads that sign."""
    return [
        reading
        for a in anchors
        for reading in ((a, *(a[:-1] + p for p in PERCENT_READINGS)) if a.endswith("%") else (a,))
    ]


def find_anchor(
    spec: FieldSpec,
    page_lines: list[list[list[Word]]],
    max_distance: int = 2,
    relaxed: bool = False,
) -> tuple[int, Match] | None:
    """The anchor's match (page index, match); ``relaxed`` adds ``anchor_slack`` edits."""
    found: list[tuple[int, Match]] = []
    for pi, lines in enumerate(page_lines):
        for phrase in _readings(spec.anchors):
            slack = anchor_slack(phrase) if relaxed else 0
            if relaxed and not slack:
                continue
            found.extend((pi, m) for m in find_in_lines(lines, phrase, max_distance, slack))
    if not found:
        return None
    found.sort(key=lambda t: (t[0], t[1].line, t[1].start))
    if spec.occurrence == 1:
        best = min(m.dist for _, m in found)
        found = [t for t in found if t[1].dist == best]
    return found[spec.occurrence - 1] if spec.occurrence <= len(found) else None


# --------------------------------------------------------------------------- value parsing


def parse_money(text: str) -> str | None:
    """An amount in the format of the current country (``ScannerAdapter.parse_number``)."""
    return current_adapter().parse_number(text)


def parse_date(text: str) -> tuple[str | None, bool]:
    """A date in the format of the current country (``ScannerAdapter.parse_date``)."""
    return current_adapter().parse_date(text)


def _default_pattern(field_type: str, adapter: ScannerAdapter) -> re.Pattern[str]:
    if field_type in adapter.identifiers:
        return adapter.identifiers[field_type].pattern
    if field_type == "date":
        return adapter.date_pattern
    return DEFAULT_PATTERNS[field_type]


def _numeric_fix(text: str) -> tuple[str, bool]:
    """Replace OCR lookalike letters inside tokens that are otherwise numeric (e.g. ``2О24``)."""
    lookalikes = current_adapter().digit_lookalikes
    changed = False
    out = []
    for tok in re.split(r"(\s+)", text):
        if (
            any(c.isdigit() for c in tok)
            and all(c in _NUMERIC_CHARS or c in lookalikes for c in tok)
            and any(c in lookalikes for c in tok)
        ):
            fixed = "".join(lookalikes.get(c, c) for c in tok)
            out.append(fixed)
            changed = True
        else:
            out.append(tok)
    return "".join(out), changed


# where each word sits in the joined text: (start, end, word)
type Spans = list[tuple[int, int, Word]]


def _join(words: list[Word]) -> tuple[str, Spans]:
    text = ""
    spans: Spans = []
    for w in words:
        if text:
            text += " "
        spans.append((len(text), len(text) + len(w.text), w))
        text += w.text
    return text, spans


def _span_words(spans: Spans, start: int, end: int) -> list[Word]:
    return [w for s, e, w in spans if s < end and e > start]


def parse_value(spec: FieldSpec, words: list[Word]) -> _Parsed | None:
    if not words:
        return None
    text, spans = _join(words)
    t = spec.type
    if t == "text":
        return _parse_text(spec, text, spans)
    if t == "checkbox":
        return _parse_checkbox(text, words)
    adapter = current_adapter()
    if t in adapter.identifiers:
        return _parse_id(spec, text, spans)
    if t == "iban":
        return _parse_iban(spec, text, spans)

    fixed, changed = _numeric_fix(text)
    if changed:
        # offsets are unchanged: lookalike substitution is one character for one character
        text = fixed
    pattern = spec.regex or _default_pattern(t, adapter)
    m = pattern.search(text)
    if not m:
        return None
    raw = m.group(0).strip()
    used = _span_words(spans, m.start(), m.end())
    p = _Parsed("", raw, used)
    if changed:
        p.factor *= F_REPAIRED
        p.repaired = True
        p.checks.append({"name": "ocr_lookalike_repair", "status": "repaired"})
    return p if _set_value(p, t, raw) else None


def _set_value(p: _Parsed, t: str, raw: str) -> bool:
    """Sets the value of a money, year or date match; False when ``raw`` has none of that type."""
    if t == "money":
        v = parse_money(raw)
        if v is None:
            return False
        p.value = v
    elif t == "year":
        year = re.search(r"\d{4}", raw)
        y = int(year.group(0)) if year else 0
        p.value = str(y)
        ok = 1990 <= y <= 2100
        p.checks.append({"name": "year_range", "status": "passed" if ok else "failed"})
        if not ok:
            p.factor *= F_ODD_YEAR
            p.valid = False
    else:  # date
        iso, ok = parse_date(raw)
        if iso is None:
            return False
        p.value = iso
        p.checks.append({"name": "calendar_date", "status": "passed" if ok else "failed"})
        if not ok:
            p.factor *= F_INVALID
            p.valid = False
    return True


def _parse_text(spec: FieldSpec, text: str, spans: Spans) -> _Parsed | None:
    repaired = False
    if spec.regex:
        m = spec.regex.search(text)
        if m is None and spec.ocr is not None and spec.ocr.confusions:
            text, repaired = _unconfused(text, spec.ocr.confusions), True
            m = spec.regex.search(text)
        if not m:
            return None
        raw, used = m.group(0), _span_words(spans, m.start(), m.end())
    else:
        raw, used = text, [w for _, _, w in spans]
    value = re.sub(r"^[\s:;,\-–]+|[\s:;,]+$", "", raw)
    value = current_adapter().tidy_text(re.sub(r"\s+", " ", value))
    if not value:
        return None
    p = _Parsed(value, raw.strip(), used)
    if repaired:
        p.factor *= F_REPAIRED
        p.checks.append({"name": "ocr_lookalike_repair", "status": "repaired"})
    return p


def _unconfused(text: str, confusions: tuple[tuple[str, str], ...]) -> str:
    """The text with the adapter's letter folds and the template's known misreads undone; every
    replacement keeps the length, so positions still point at the same words."""
    out = text.upper()
    if len(out) != len(text):
        return text
    for _name, table in current_adapter().iban_fold_variants:
        out = out.translate(table) if table is not None else out
    for wrong, right in confusions:
        out = re.sub(rf"(?<!\w){re.escape(wrong)}", right, out)
    return out


def _parse_checkbox(text: str, words: list[Word]) -> _Parsed | None:
    boxes = list(_BOX_RE.finditer(text))
    if not boxes:
        return None
    first = boxes[0]
    _, spans = _join(words)
    used = _span_words(spans, first.start(), first.end())
    marked = bool(first.group(1))
    p = _Parsed(marked, first.group(0), used or words)
    if not marked:
        p.factor *= F_EMPTY_BOX
    return p


def _id_candidates(spec: FieldSpec, text: str, spans: Spans) -> list[tuple[str, list[Word]]]:
    adapter = current_adapter()
    rule = adapter.identifiers[spec.type]
    pattern = spec.regex or rule.pattern
    out = [(m.group(0), _span_words(spans, m.start(), m.end())) for m in pattern.finditer(text)]
    if out:
        return out
    loose = []
    for _, _, w in spans:
        compact = re.sub(r"[\s.\-]", "", w.text)
        if len(compact) in rule.lengths and all(
            c.isdigit() or c in adapter.digit_lookalikes for c in compact
        ):
            loose.append((w.text, [w]))
    return loose


def _parse_id(spec: FieldSpec, text: str, spans: Spans) -> _Parsed | None:
    cands = _id_candidates(spec, text, spans)
    if not cands:
        return None
    adapter = current_adapter()
    validator = adapter.identifiers[spec.type].validate
    scored = []
    for raw, used in cands:
        rep = adapter.repair_digits(raw, validator)
        scored.append((not rep.valid, rep, raw, used))
    scored.sort(key=lambda t: t[0])  # stable: first valid candidate wins, else the first one
    _, rep, raw, used = scored[0]
    p = _Parsed(rep.value, raw.strip(), used, valid=rep.valid, repaired=rep.valid and rep.repaired)
    name = "checksum"
    if not rep.valid:
        p.factor *= F_INVALID
        p.checks.append({"name": name, "status": "failed"})
    elif rep.repaired and rep.value != re.sub(r"[\s.\-]", "", raw):
        p.factor *= F_REPAIRED
        p.checks.append({"name": name, "status": "repaired"})
    else:
        p.checks.append({"name": name, "status": "passed"})
        p.repaired = False
    return p


def _parse_iban(spec: FieldSpec, text: str, spans: Spans) -> _Parsed | None:
    """Raw text first; then the adapter's lookalike folds (for BG, Cyrillic to Latin); then its
    digit-position lookalike repair. A repaired value is accepted only if mod-97 passes."""
    adapter = current_adapter()
    pattern = spec.regex or DEFAULT_PATTERNS["iban"]
    first: _Parsed | None = None
    for name, table in adapter.iban_fold_variants:
        folded = text if table is None else text.translate(table)  # 1:1, offsets preserved
        m = pattern.search(folded)
        if not m:
            continue
        raw = text[m.start() : m.end()]
        value = normalise_iban(m.group(0))
        used = _span_words(spans, m.start(), m.end())
        if is_valid_iban(value):
            p = _Parsed(value, raw.strip(), used)
            if name == "raw":
                p.checks.append({"name": "iban_mod97", "status": "passed"})
            else:
                p.factor, p.repaired = F_REPAIRED, True
                p.checks.append({"name": "iban_mod97", "status": "repaired"})
            return p
        fixed = adapter.repair_iban(value)
        if fixed:
            p = _Parsed(fixed, raw.strip(), used, factor=F_REPAIRED, repaired=True)
            p.checks.append({"name": "iban_mod97", "status": "repaired"})
            return p
        if first is None:
            first = _Parsed(value, raw.strip(), used, factor=F_INVALID, valid=False)
            first.checks.append({"name": "iban_mod97", "status": "failed"})
    return first


# --------------------------------------------------------------------------- orchestration


def _base_conf(words: list[Word]) -> float:
    return min((w.conf for w in words), default=0.0)


def _pad(bbox: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    x0, y0, x1, y1 = bbox
    return (max(0.0, x0 - 0.006), max(0.0, y0 - 0.004), min(1.0, x1 + 0.006), min(1.0, y1 + 0.004))


def _apply_reread(
    spec: FieldSpec, p: _Parsed, conf: float, page: int, reread: Reread
) -> tuple[_Parsed, float]:
    assert spec.ocr is not None
    bbox = union_bbox(p.words)
    if bbox is None:
        return p, conf
    words2 = reread(page, _pad(bbox), spec.ocr)
    p2 = parse_value(spec, words2) if words2 else None
    if p2 is None:
        return p, conf
    conf2 = round(_base_conf(p2.words) * p2.factor, 4)
    if spec.type in current_adapter().identifiers or spec.type == "iban":
        if not p.valid and p2.valid:
            p2.checks.append({"name": "reread", "status": "fixed"})
            return p2, min(conf2, 0.85)
        return p, conf
    if p2.value == p.value:
        p.checks.append({"name": "reread", "status": "agrees"})
        return p, max(conf, conf2)
    p.checks.append({"name": "reread", "status": "disagrees"})
    return p, min(conf, conf2) * 0.7


def extract(
    template: Template,
    pages: list[PageWords],
    *,
    reread: Reread | None = None,
    read_box: BoxReader | None = None,
) -> ExtractResult:
    page_lines = [group_lines(p.words) for p in pages]
    max_d = template.classify.max_edit_distance
    results: dict[str, FieldResult] = {}
    missing: list[str] = []
    hits = {k: _locate(spec, page_lines, max_d) for k, spec in template.fields.items()}
    for key, spec in template.fields.items():
        hit = hits[key]
        if hit is not None and _is_another_label(hit, hits.values()):
            hit = None  # "ЕИК на наемодателя" two letters off is "ЕИК на наемателя"
        res = _extract_field(spec, hit, pages, page_lines, _Readers(reread, read_box, max_d))
        if res is None:
            missing.append(key)
        else:
            results[key] = res
    return ExtractResult(
        fields=results,
        missing=missing,
        missing_required=[k for k in missing if template.fields[k].required],
    )


@dataclass(frozen=True)
class _Readers:
    """What the OCR path can look at again: a region (re-read) and a check box (pixels)."""

    reread: Reread | None = None
    read_box: BoxReader | None = None
    max_distance: int = 2


@dataclass(frozen=True)
class _Hit:
    """Where a field's label is: page index, match, and whether it took the extra edits."""

    page: int
    match: Match
    relaxed: bool = False


def _locate(spec: FieldSpec, page_lines: list[list[list[Word]]], max_d: int) -> _Hit | None:
    found = find_anchor(spec, page_lines, max_d)
    if found is not None:
        return _Hit(*found)
    if _verifiable(spec):
        found = find_anchor(spec, page_lines, max_d, relaxed=True)
    return _Hit(*found, relaxed=True) if found is not None else None


def _is_another_label(hit: _Hit, others: Iterable[_Hit | None]) -> bool:
    """Whether the words found are, letter for letter, the label of another field."""
    m = hit.match
    return m.dist > 0 and any(
        o.match.dist == 0
        and (o.page, o.match.line, o.match.start, o.match.end) == (hit.page, m.line, m.start, m.end)
        for o in others
        if o is not None
    )


def _verifiable(spec: FieldSpec) -> bool:
    """Types whose value carries its own check (a checksum or mod-97)."""
    return spec.type in current_adapter().identifiers or spec.type == "iban"


def _box_from_pixels(m: Match, page: int, read_box: BoxReader) -> _Parsed | None:
    """A check box the text did not show as one, read from the pixels left of its label."""
    label = union_bbox(list(m.words))
    if label is None:
        return None
    marked = read_box(page, label)
    if marked is None:
        return None
    raw = "[X]" if marked else "[ ]"
    conf = sorted(w.conf for w in m.words)[len(m.words) // 2]  # the label's median, not its worst
    where = Word(raw, conf, m.words[0].page, *label)  # the box sits at the label's left edge
    p = _Parsed(marked, raw, [where], factor=F_BOX_PIXELS)
    if not marked:
        p.factor *= F_EMPTY_BOX
    p.checks.append({"name": "box_pixels", "status": "read"})
    return p


def _extract_field(
    spec: FieldSpec,
    hit: _Hit | None,
    pages: list[PageWords],
    page_lines: list[list[list[Word]]],
    readers: _Readers,
) -> FieldResult | None:
    if hit is None:
        return None
    pi, m, relaxed = hit.page, hit.match, hit.relaxed
    page_no = pages[pi].number
    words = region_words(spec, page_lines[pi], m, readers.max_distance)
    p = parse_value(spec, words)
    if p is None and spec.type == "checkbox" and readers.read_box is not None:
        p = _box_from_pixels(m, page_no, readers.read_box)
    if p is None or not p.words:
        return None
    if relaxed:
        if not p.valid:
            return None  # a label that far off counts only when the value proves itself
        p.factor *= F_RELAXED_ANCHOR
        p.checks.append({"name": "anchor", "status": "relaxed"})
    conf = round(_base_conf(p.words) * p.factor, 4)
    # an identifier that passes its check keeps its reading whatever a re-read says (_apply_reread)
    needs = not p.valid if _verifiable(spec) else p.repaired or conf < 0.9 or not p.valid
    if readers.reread is not None and spec.ocr is not None and needs and spec.type != "text":
        p, conf = _apply_reread(spec, p, conf, page_no, readers.reread)
        conf = round(conf, 4)
    return FieldResult(
        key=spec.key,
        type=spec.type,
        value=p.value,
        raw=p.raw,
        confidence=conf,
        page=page_no,
        bbox=union_bbox(p.words),
        checks=list(p.checks),
    )


def cap_unverified(
    fields: dict[str, FieldResult], corroborated: set[str], *, ocr_path: bool
) -> None:
    """OCR path: a value nothing independently confirms never reaches high confidence.

    Confirmed means a checksum passed without repair (EGN, EIK, IBAN) or the field takes part in a
    passed equality check (a single misread digit breaks the arithmetic).
    """
    if not ocr_path:
        return
    for f in fields.values():
        if f.type in ("egn", "personal_id", "eik", "iban"):
            ok = any(
                c["name"] in ("checksum", "iban_mod97") and c["status"] == "passed"
                for c in f.checks
            )
            if ok:
                continue
        elif f.key in corroborated:
            continue
        f.confidence = min(f.confidence, VERIFIED_CAP)
