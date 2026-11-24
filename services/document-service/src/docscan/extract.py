"""Per-field extraction: locate the anchor label, take the value from the declared region, apply
the pattern, parse by type, validate."""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from . import identifiers as ids
from .fuzzy import Match, find_in_lines, normalise
from .templates import FieldSpec, OcrHints, Template
from .words import PageWords, Word, group_lines, union_bbox

# Confidence factors (multiplied into the OCR / text-layer confidence).
F_REPAIRED = 0.7
F_INVALID = 0.4
F_ODD_YEAR = 0.5
F_EMPTY_BOX = 0.85  # an unticked checkbox is "absence of a mark": never high confidence
VERIFIED_CAP = 0.89  # OCR values nothing independently confirms stay below the 0.9 line

MONEY_RE = re.compile(r"-?\d{1,3}(?:[  ]\d{3})+(?:[.,]\d{1,2})?(?!\d)|-?\d+(?:[.,]\d{1,2})?")
DEFAULT_PATTERNS: dict[str, re.Pattern[str]] = {
    "money": MONEY_RE,
    "egn": re.compile(r"\b\d{10}\b"),
    "personal_id": re.compile(r"\b\d{10}\b"),
    "eik": re.compile(r"\b\d{13}\b|\b\d{9}\b"),
    "iban": re.compile(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{2,4}){3,8}\b"),
    "year": re.compile(r"\b(?:19|20)\d{2}\b"),
    "date": re.compile(r"\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b"),
}
_BOX_RE = re.compile(r"[\[\(I|l]\s*([XxХх×✓✔☑]?)\s*[\]\)I|l]")
_NUMERIC_TOKEN_CHARS = set("0123456789,.-/") | set(ids._DIGIT_LOOKALIKES)
_ID_LENGTHS = {"egn": (10,), "personal_id": (10,), "eik": (9, 13)}
# personal_id: the "ЕГН/ЛН/ЛНЧ" box of the NRA forms, valid as either checksum
_ID_VALIDATORS = {
    "egn": ids.is_valid_egn,
    "personal_id": ids.is_valid_personal_id,
    "eik": ids.is_valid_eik,
}

Reread = Callable[[int, tuple[float, float, float, float], OcrHints], list[Word]]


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

    def to_dict(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "type": self.type,
            "value": self.value,
            "raw": self.raw,
            "confidence": self.confidence,
            "page": self.page,
            "bbox": list(self.bbox) if self.bbox else None,
            "checks": self.checks,
        }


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
    ax0 = min(w.x0 for w in m.words)
    ax1 = max(w.x1 for w in m.words)
    acy = sum(w.cy for w in m.words) / len(m.words)
    ah = max(w.h for w in m.words)
    rows = 0
    for ln in lines[m.line + 1 :]:
        lcy = sum(w.cy for w in ln) / len(ln)
        if lcy <= acy + 0.3 * ah:
            continue
        if lcy - acy > 0.12 * spec.row:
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


def find_anchor(
    spec: FieldSpec, page_lines: list[list[list[Word]]], max_distance: int = 2
) -> tuple[int, Match] | None:
    found: list[tuple[int, Match]] = []
    for pi, lines in enumerate(page_lines):
        for phrase in spec.anchors:
            found.extend((pi, m) for m in find_in_lines(lines, phrase, max_distance))
    if not found:
        return None
    found.sort(key=lambda t: (t[0], t[1].line, t[1].start))
    if spec.occurrence == 1:
        best = min(m.dist for _, m in found)
        found = [t for t in found if t[1].dist == best]
    return found[spec.occurrence - 1] if spec.occurrence <= len(found) else None


# --------------------------------------------------------------------------- value parsing


def parse_money(text: str) -> str | None:
    s = text.replace(" ", " ").replace("−", "-").strip()
    neg = s.startswith("-")
    s = re.sub(r"[^\d,.]", "", s).strip(",.")  # drops currency text such as "лв."
    if not s or not any(c.isdigit() for c in s):
        return None
    last = max(s.rfind(","), s.rfind("."))
    if last == -1:
        whole, frac = s, ""
    else:
        tail = s[last + 1 :]
        if s.count(s[last]) > 1:  # the same separator repeats: all are thousands separators
            whole, frac = re.sub(r"[,.]", "", s), ""
        else:
            whole, frac = re.sub(r"[,.]", "", s[:last]), tail
    try:
        d = Decimal(f"{whole or '0'}.{frac or '0'}")
    except InvalidOperation:
        return None
    return f"{-d if neg else d:.2f}"


def parse_date(text: str) -> tuple[str | None, bool]:
    m = re.match(r"^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$", text.strip())
    if not m:
        return None, False
    d, mo, y = (int(g) for g in m.groups())
    try:
        return date(y, mo, d).isoformat(), True
    except ValueError:
        return f"{y:04d}-{mo:02d}-{d:02d}", False


def _numeric_fix(text: str) -> tuple[str, bool]:
    """Replace OCR lookalike letters inside tokens that are otherwise numeric (e.g. ``2О24``)."""
    changed = False
    out = []
    for tok in re.split(r"(\s+)", text):
        if (
            any(c.isdigit() for c in tok)
            and all(c in _NUMERIC_TOKEN_CHARS for c in tok)
            and any(c in ids._DIGIT_LOOKALIKES for c in tok)
        ):
            fixed = "".join(ids._DIGIT_LOOKALIKES.get(c, c) for c in tok)
            out.append(fixed)
            changed = True
        else:
            out.append(tok)
    return "".join(out), changed


def _join(words: list[Word]) -> tuple[str, list[tuple[int, int, Word]]]:
    text, spans = "", []
    for w in words:
        if text:
            text += " "
        spans.append((len(text), len(text) + len(w.text), w))
        text += w.text
    return text, spans


def _span_words(spans: list[tuple[int, int, Word]], start: int, end: int) -> list[Word]:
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
    if t in _ID_VALIDATORS:
        return _parse_id(spec, text, spans)
    if t == "iban":
        return _parse_iban(spec, text, spans)

    fixed, changed = _numeric_fix(text)
    if changed:
        # offsets are unchanged: lookalike substitution is one character for one character
        text = fixed
    pattern = spec.regex or DEFAULT_PATTERNS[t]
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
    if t == "money":
        v = parse_money(raw)
        if v is None:
            return None
        p.value = v
    elif t == "year":
        y = int(re.search(r"\d{4}", raw).group(0)) if re.search(r"\d{4}", raw) else 0
        p.value = str(y)
        ok = 1990 <= y <= 2100
        p.checks.append({"name": "year_range", "status": "passed" if ok else "failed"})
        if not ok:
            p.factor *= F_ODD_YEAR
            p.valid = False
    else:  # date
        iso, ok = parse_date(raw)
        if iso is None:
            return None
        p.value = iso
        p.checks.append({"name": "calendar_date", "status": "passed" if ok else "failed"})
        if not ok:
            p.factor *= F_INVALID
            p.valid = False
    return p


def _parse_text(spec: FieldSpec, text: str, spans) -> _Parsed | None:
    if spec.regex:
        m = spec.regex.search(text)
        if not m:
            return None
        raw, used = m.group(0), _span_words(spans, m.start(), m.end())
    else:
        raw, used = text, [w for _, _, w in spans]
    value = re.sub(r"^[\s:;,\-–]+|[\s:;,]+$", "", raw)
    value = re.sub(r"\s+", " ", value)
    return _Parsed(value, raw.strip(), used) if value else None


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


def _id_candidates(spec: FieldSpec, text: str, spans) -> list[tuple[str, list[Word]]]:
    pattern = spec.regex or DEFAULT_PATTERNS[spec.type]
    out = [(m.group(0), _span_words(spans, m.start(), m.end())) for m in pattern.finditer(text)]
    if out:
        return out
    lengths = _ID_LENGTHS[spec.type]
    loose = []
    for _, _, w in spans:
        compact = re.sub(r"[\s.\-]", "", w.text)
        if len(compact) in lengths and all(
            c.isdigit() or c in ids._DIGIT_LOOKALIKES for c in compact
        ):
            loose.append((w.text, [w]))
    return loose


def _parse_id(spec: FieldSpec, text: str, spans) -> _Parsed | None:
    cands = _id_candidates(spec, text, spans)
    if not cands:
        return None
    validator = _ID_VALIDATORS[spec.type]
    scored = []
    for raw, used in cands:
        rep = ids.repair_digits(raw, validator)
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


_CYR_TO_LAT = str.maketrans("ВСЕТНАКМОРХ", "BCETHAKMOPX")
_FOLD_VARIANTS = (
    ("raw", None),
    ("cyrillic_to_latin_s", {ord("З"): "S", ord("з"): "S", **_CYR_TO_LAT}),
    ("cyrillic_to_latin_3", {ord("З"): "3", ord("з"): "3", **_CYR_TO_LAT}),
)


def _iban_digit_repair(value: str) -> str | None:
    if len(value) == 22 and value[0] == "B":
        value = "BG" + value[2:]  # OCR reads the G of BG as C or 6; mod-97 still has to pass
    if not (value.startswith("BG") and len(value) == 22):
        return None
    chars = list(value)
    for i in (2, 3, *range(8, 14)):
        chars[i] = ids._DIGIT_LOOKALIKES.get(chars[i], chars[i])
    fixed = "".join(chars)
    return fixed if ids.is_valid_iban(fixed) else None


def _parse_iban(spec: FieldSpec, text: str, spans) -> _Parsed | None:
    """Raw text first; then Cyrillic lookalikes folded to Latin; then digit-position lookalike
    repair. A repaired value is accepted only if the mod-97 check passes."""
    pattern = spec.regex or DEFAULT_PATTERNS["iban"]
    first: _Parsed | None = None
    for name, table in _FOLD_VARIANTS:
        folded = text if table is None else text.translate(table)  # 1:1, offsets preserved
        m = pattern.search(folded)
        if not m:
            continue
        raw = text[m.start() : m.end()]
        value = ids.normalise_iban(m.group(0))
        used = _span_words(spans, m.start(), m.end())
        if ids.is_valid_iban(value):
            p = _Parsed(value, raw.strip(), used)
            if name == "raw":
                p.checks.append({"name": "iban_mod97", "status": "passed"})
            else:
                p.factor, p.repaired = F_REPAIRED, True
                p.checks.append({"name": "iban_mod97", "status": "repaired"})
            return p
        fixed = _iban_digit_repair(value)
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
    if spec.type in _ID_LENGTHS or spec.type == "iban":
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
    template: Template, pages: list[PageWords], *, reread: Reread | None = None
) -> ExtractResult:
    page_lines = [group_lines(p.words) for p in pages]
    max_d = template.classify.max_edit_distance
    results: dict[str, FieldResult] = {}
    missing: list[str] = []
    for key, spec in template.fields.items():
        res = _extract_field(spec, pages, page_lines, max_d, reread)
        if res is None:
            missing.append(key)
        else:
            results[key] = res
    return ExtractResult(
        fields=results,
        missing=missing,
        missing_required=[k for k in missing if template.fields[k].required],
    )


def _extract_field(
    spec: FieldSpec,
    pages: list[PageWords],
    page_lines: list[list[list[Word]]],
    max_d: int,
    reread: Reread | None,
) -> FieldResult | None:
    hit = find_anchor(spec, page_lines, max_d)
    if hit is None:
        return None
    pi, m = hit
    words = region_words(spec, page_lines[pi], m, max_d)
    p = parse_value(spec, words)
    if p is None or not p.words:
        return None
    conf = round(_base_conf(p.words) * p.factor, 4)
    page_no = pages[pi].number
    needs = not p.valid or p.repaired or conf < 0.9
    if reread is not None and spec.ocr is not None and needs and spec.type != "text":
        p, conf = _apply_reread(spec, p, conf, page_no, reread)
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
