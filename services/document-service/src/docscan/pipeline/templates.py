"""Load and validate YAML templates (data, not code). See SKILL.md for the format."""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from types import MappingProxyType
from typing import Any

import yaml

from docscan.pipeline.adapters import current_adapter
from docscan.pipeline.expr import Expr, ExprError, parse_expr

REGIONS = ("right_of", "below", "above", "same_line", "table_cell", "grid")
# Country-neutral field types; identifier types (BG: egn, personal_id, eik) come from the adapter.
CORE_TYPES = ("text", "money", "iban", "year", "date", "checkbox")
# Usable in a check: amounts and years as they are, a date as its day number (two dates subtract to
# days) and a text field read as digits only (``ocr.whitelist`` of the ten digits), a count.
NUMERIC_TYPES = ("money", "year", "date")
DIGITS = "0123456789"
ZONES = ("top", "middle", "bottom")
ON_FAIL = ("flag", "reject")
# What of the page's recognised text is kept beside the images (readtext.py): every line, or only
# the words of the fields read, for a paper that also says what nobody may keep (a diagnosis).
TEXT_FULL, TEXT_FIELDS_ONLY = "full", "fields_only"
ANY_YEAR = "any"  # validYears of a layout that serves every tax year (not a dated tax form)

_TOP_KEYS = {
    "doc_type", "layout", "version", "locale", "languages", "validYears", "classify", "fields",
    "checks", "maps_to", "recognised_text",
}  # fmt: skip
_CLASSIFY_KEYS = {
    "threshold", "margin", "form_number", "title_phrases", "negative_phrases", "anchors",
    "max_edit_distance",
}  # fmt: skip
_FIELD_KEYS = {
    "anchor", "region", "pattern", "type", "required", "ocr", "occurrence", "max_gap", "row",
    "column", "until",
}  # fmt: skip
_CHECK_KEYS = {"name", "expr", "any_of", "tolerance", "on_fail", "when"}
_KEY_RE = re.compile(r"^[a-z][a-z0-9_]*$")
# ``{vat_standard}`` in a check: a number of the pack's templates/constants.yaml
_CONSTANT_RE = re.compile(r"\{([a-z][a-z0-9_]*)\}")
# ``{vat_standard%}`` in a printed label: the same number as papers print it, "20%"
_PERCENT_RE = re.compile(r"\{([a-z][a-z0-9_]*)%\}")
CONSTANTS_FILE = "constants.yaml"
_CONSTANT_KEYS = {"key", "value", "unit", "article", "verify"}
_DECIMAL_RE = re.compile(r"^\d+(?:\.\d+)?$")
type Constants = Mapping[str, Decimal]
NO_CONSTANTS: Constants = MappingProxyType({})


class TemplateError(ValueError):
    """Raised with every problem found, one per line, each prefixed by the file and path."""

    def __init__(self, source: str, problems: list[str]):
        self.source = source
        self.problems = problems
        super().__init__(f"invalid template {source}:\n  " + "\n  ".join(problems))


@dataclass(frozen=True)
class OcrHints:
    psm: int = 7
    whitelist: str | None = None
    # (misread, meant) pairs of equal length at the start of a word, for a text field whose
    # pattern does not match as read: "ВС" for the BG of a VAT number, "ВСМ" for BGN
    confusions: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True)
class AnchorSpec:
    text: str
    zone: str


@dataclass(frozen=True)
class ClassifyConfig:
    threshold: float
    margin: float
    form_number: str | None
    title_phrases: tuple[str, ...]
    negative_phrases: tuple[str, ...]
    anchors: tuple[AnchorSpec, ...]
    max_edit_distance: int = 2


@dataclass(frozen=True)
class FieldSpec:
    key: str
    anchors: tuple[str, ...]
    region: str
    type: str
    required: bool = False
    pattern: str | None = None
    ocr: OcrHints | None = None
    occurrence: int = 1
    max_gap: float = 0.06
    row: int = 1
    # region grid: the column header(s). The value is on the anchor's (row label's) line, in
    # the words whose centre is within max_gap of the header's centre; the first header above
    # the row in reading order is used.
    column: tuple[str, ...] = ()
    # region below or table_cell: a line with one of these phrases ends the table, so the totals
    # under a short table are not read as its next rows
    until: tuple[str, ...] = ()

    @property
    def regex(self) -> re.Pattern[str] | None:
        return re.compile(self.pattern) if self.pattern else None


@dataclass(frozen=True)
class CheckSpec:
    name: str
    # One comparison, or several under ``any_of``: the check passes when one of them holds; those
    # whose fields have no value are left out.
    exprs: tuple[Expr, ...]
    tolerance: Decimal
    on_fail: str
    when: str | None = None  # a checkbox field: the check runs only when it is ticked

    @property
    def names(self) -> tuple[str, ...]:
        return tuple(dict.fromkeys(n for e in self.exprs for n in e.names))


@dataclass(frozen=True)
class Template:
    doc_type: str
    layout: str
    version: int
    locale: str
    languages: tuple[str, ...]
    classify: ClassifyConfig
    fields: dict[str, FieldSpec]
    checks: tuple[CheckSpec, ...] = ()
    maps_to: dict[str, Any] = field(default_factory=dict)
    source: str = ""
    # Tax years the layout serves (``validYears``, CY13); empty: the year of the pack it is in.
    valid_years: tuple[int, ...] = ()
    recognised_text: str = TEXT_FULL
    any_year: bool = False  # ``validYears: any``: a layout that does not change with the tax year
    pack_year: int = (
        0  # the year of the pack it was loaded from (pipeline.packs); 0 when not from a pack
    )


def field_types() -> tuple[str, ...]:
    """The field types a template may use: the core ones and the adapter's identifier types."""
    return (*CORE_TYPES, *current_adapter().identifiers)


def load_templates(directory: Path | str) -> list[Template]:
    """Load every ``<doc_type>/<layout>.yaml`` of one folder (``*.example.yaml`` files are skipped).
    The templates of a country and year: ``docscan.pipeline.packs.templates_for``."""
    root = Path(directory)
    found = sorted(p for p in root.glob("*/*.yaml") if not p.name.endswith(".example.yaml"))
    constants = load_constants(root / CONSTANTS_FILE)
    templates = [load_template(p, constants) for p in found]
    seen: dict[tuple[str, str], str] = {}
    for t in templates:
        key = (t.doc_type, t.layout)
        if key in seen:
            raise TemplateError(t.source, [f"duplicate doc_type/layout {key}; also in {seen[key]}"])
        seen[key] = t.source
    return templates


def load_template(path: Path | str, constants: Constants = NO_CONSTANTS) -> Template:
    p = Path(path)
    return parse_template(_read_yaml(p), source=str(p), constants=constants)


def _read_yaml(p: Path) -> Any:
    try:
        return yaml.safe_load(p.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        raise TemplateError(str(p), [f"not valid YAML: {exc}"]) from exc


def load_constants(path: Path) -> Constants:
    """The numbers of a pack that its templates' checks use (tax rates), by key. Values are quoted
    decimals: a YAML float would already have lost digits."""
    if not path.is_file():
        return NO_CONSTANTS
    data = _read_yaml(path)
    rows = data.get("constants") if isinstance(data, dict) else None
    if not isinstance(rows, list):
        raise TemplateError(str(path), ["constants: must be a list"])
    problems: list[str] = []
    out: dict[str, Decimal] = {}
    for i, row in enumerate(rows):
        _parse_constant(row, f"constants[{i}]", out, problems)
    if problems:
        raise TemplateError(str(path), problems)
    return MappingProxyType(out)


def _parse_constant(row: Any, where: str, out: dict[str, Decimal], problems: list[str]) -> None:
    if not isinstance(row, dict):
        problems.append(f"{where}: must be a mapping")
        return
    _unknown(row, _CONSTANT_KEYS, f"{where}.", problems)
    key = _str(row, "key", f"{where}.", problems, pattern=_KEY_RE)
    value = _str(row, "value", f"{where}.", problems, pattern=_DECIMAL_RE)
    _str(row, "article", f"{where}.", problems)
    if key in out:
        problems.append(f"{where}.key: duplicate {key!r}")
    if _DECIMAL_RE.match(value):
        out[key] = Decimal(value)


def parse_template(
    data: Any, source: str = "<memory>", constants: Constants = NO_CONSTANTS
) -> Template:
    problems: list[str] = []
    if not isinstance(data, dict):
        raise TemplateError(source, ["top level must be a mapping"])
    _unknown(data, _TOP_KEYS, "", problems)
    data = _with_percents(data, constants, problems)

    doc_type = _str(data, "doc_type", "", problems, pattern=_KEY_RE)
    layout = _str(data, "layout", "", problems, pattern=_KEY_RE)
    version = data.get("version")
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        problems.append("version: must be an integer >= 1")
        version = 0
    adapter = current_adapter()
    locale = _str(data, "locale", "", problems, default=adapter.template_locale)
    languages = data.get("languages", list(adapter.template_languages))
    if not isinstance(languages, list) or not all(isinstance(x, str) for x in languages):
        problems.append("languages: must be a list of strings")
        languages = []
    any_year = data.get("validYears") == ANY_YEAR
    valid_years = () if any_year else _valid_years(data.get("validYears"), problems)

    classify = _parse_classify(data.get("classify"), problems)
    fields = _parse_fields(data.get("fields"), problems)
    checks = _parse_checks(data.get("checks", []), fields, constants, problems)

    maps_to = data.get("maps_to", {})
    if not isinstance(maps_to, dict):
        problems.append("maps_to: must be a mapping")
        maps_to = {}

    recognised_text = data.get("recognised_text", TEXT_FULL)
    if recognised_text not in (TEXT_FULL, TEXT_FIELDS_ONLY):
        problems.append(f"recognised_text: must be {TEXT_FULL} or {TEXT_FIELDS_ONLY}")

    if problems:
        raise TemplateError(source, problems)
    assert classify is not None
    return Template(
        doc_type=doc_type,
        layout=layout,
        version=version,
        locale=locale,
        languages=tuple(languages),
        classify=classify,
        fields=fields,
        checks=tuple(checks),
        maps_to=maps_to,
        source=source,
        valid_years=valid_years,
        any_year=any_year,
        recognised_text=recognised_text,
    )


def _with_percents(node: Any, constants: Constants, problems: list[str]) -> Any:
    """The template with every ``{key%}`` in its texts replaced by the pack's rate in percent."""
    if isinstance(node, dict):
        return {k: _with_percents(v, constants, problems) for k, v in node.items()}
    if isinstance(node, list):
        return [_with_percents(v, constants, problems) for v in node]
    if not isinstance(node, str) or "%}" not in node:
        return node
    problems.extend(
        f"{node!r}: unknown constant {key!r} (see {CONSTANTS_FILE})"
        for key in _PERCENT_RE.findall(node)
        if key not in constants
    )
    return _PERCENT_RE.sub(lambda m: _percent(constants.get(m.group(1), Decimal(1))), node)


def _percent(share: Decimal) -> str:
    """0.20 as "20%", 0.025 as "2.5%"."""
    text = f"{share * 100:f}"
    return (text.rstrip("0").rstrip(".") if "." in text else text) + "%"


def _valid_years(v: Any, problems: list[str]) -> tuple[int, ...]:
    """``validYears``: absent, or a non-empty list of distinct four-digit years (sorted); ``any``
    is handled by the caller."""
    if v is None:
        return ()
    ok = (
        isinstance(v, list)
        and v
        and all(isinstance(y, int) and not isinstance(y, bool) and 1900 <= y <= 2999 for y in v)
    )
    if not ok or len(set(v)) != len(v):
        problems.append(
            "validYears: must be 'any' or a non-empty list of distinct years, e.g. [2025, 2026]"
        )
        return ()
    return tuple(sorted(v))


def _unknown(data: dict[str, Any], allowed: set[str], where: str, problems: list[str]) -> None:
    problems.extend(
        f"{where}{k}: unknown key (allowed: {', '.join(sorted(allowed))})"
        for k in data
        if k not in allowed
    )


def _str(
    d: dict[str, Any],
    key: str,
    where: str,
    problems: list[str],
    *,
    default: str | None = None,
    pattern: re.Pattern[str] | None = None,
) -> str:
    v = d.get(key, default)
    if not isinstance(v, str) or not v.strip():
        problems.append(f"{where}{key}: required, must be a non-empty string")
        return ""
    if pattern and not pattern.match(v):
        problems.append(f"{where}{key}: {v!r} must match {pattern.pattern}")
    return v


def _str_list(v: Any, where: str, problems: list[str], *, required: bool) -> tuple[str, ...]:
    if v is None:
        v = []
    if not isinstance(v, list) or not all(isinstance(x, str) and x.strip() for x in v):
        problems.append(f"{where}: must be a list of non-empty strings")
        return ()
    if required and not v:
        problems.append(f"{where}: must not be empty")
    return tuple(v)


def _number(v: Any, where: str, lo: float, hi: float, problems: list[str]) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not lo <= v <= hi:
        problems.append(f"{where}: must be a number between {lo} and {hi}")
        return 0.0
    return float(v)


def _parse_classify(c: Any, problems: list[str]) -> ClassifyConfig | None:
    if not isinstance(c, dict):
        problems.append("classify: required mapping")
        return None
    _unknown(c, _CLASSIFY_KEYS, "classify.", problems)
    threshold = _number(c.get("threshold"), "classify.threshold", 0, 1, problems)
    margin = _number(c.get("margin"), "classify.margin", 0, 1, problems)
    form_number = c.get("form_number")
    if form_number is not None and not isinstance(form_number, (str, int)):
        problems.append("classify.form_number: must be null or a string")
    titles = _str_list(c.get("title_phrases"), "classify.title_phrases", problems, required=True)
    negatives = _str_list(
        c.get("negative_phrases"), "classify.negative_phrases", problems, required=False
    )
    anchors: list[AnchorSpec] = []
    raw_anchors = c.get("anchors", [])
    if not isinstance(raw_anchors, list):
        problems.append("classify.anchors: must be a list")
        raw_anchors = []
    for i, a in enumerate(raw_anchors):
        where = f"classify.anchors[{i}]"
        if not isinstance(a, dict) or set(a) - {"text", "zone"} or "text" not in a:
            problems.append(f"{where}: must be a mapping with 'text' and optional 'zone'")
            continue
        zone = a.get("zone", "middle")
        if zone not in ZONES:
            problems.append(f"{where}.zone: {zone!r} not one of {', '.join(ZONES)}")
        if not isinstance(a["text"], str) or not a["text"].strip():
            problems.append(f"{where}.text: must be a non-empty string")
            continue
        anchors.append(AnchorSpec(a["text"], zone))
    med = c.get("max_edit_distance", 2)
    if isinstance(med, bool) or not isinstance(med, int) or not 0 <= med <= 3:
        problems.append("classify.max_edit_distance: must be an integer 0-3")
        med = 2
    return ClassifyConfig(
        threshold=threshold,
        margin=margin,
        form_number=None if form_number is None else str(form_number),
        title_phrases=titles,
        negative_phrases=negatives,
        anchors=tuple(anchors),
        max_edit_distance=med,
    )


def _field_anchors(spec: dict[str, Any], where: str, problems: list[str]) -> Any:
    """The ``anchor`` of a field spec as a list or tuple of non-empty strings (empty if invalid)."""
    anchor = spec.get("anchor")
    anchors = (anchor,) if isinstance(anchor, str) else anchor
    if (
        not isinstance(anchors, (list, tuple))
        or not anchors
        or not all(isinstance(a, str) and a.strip() for a in anchors)
    ):
        problems.append(f"{where}.anchor: required string or list of strings")
        return ()
    return anchors


def _field_pattern(spec: dict[str, Any], where: str, problems: list[str]) -> Any:
    """The ``pattern`` of a field spec, or None when absent or not a valid regular expression."""
    pattern = spec.get("pattern")
    if pattern is not None:
        try:
            re.compile(pattern)
        except (re.error, TypeError) as exc:
            problems.append(f"{where}.pattern: invalid regular expression ({exc})")
            return None
    return pattern


def _positive_int(spec: dict[str, Any], key: str, where: str, problems: list[str]) -> Any:
    """``spec[key]`` (default 1) when it is an integer >= 1, else 1 with a problem noted."""
    value = spec.get(key, 1)
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        problems.append(f"{where}.{key}: must be an integer >= 1")
        return 1
    return value


def _parse_fields(f: Any, problems: list[str]) -> dict[str, FieldSpec]:
    if not isinstance(f, dict) or not f:
        problems.append("fields: required non-empty mapping")
        return {}
    out: dict[str, FieldSpec] = {}
    for key, spec in f.items():
        where = f"fields.{key}"
        if not isinstance(key, str) or not _KEY_RE.match(key):
            problems.append(f"{where}: field key must match {_KEY_RE.pattern}")
            continue
        if not isinstance(spec, dict):
            problems.append(f"{where}: must be a mapping")
            continue
        _unknown(spec, _FIELD_KEYS, f"{where}.", problems)
        anchors = _field_anchors(spec, where, problems)
        region = spec.get("region", "right_of")
        if region not in REGIONS:
            problems.append(f"{where}.region: {region!r} not one of {', '.join(REGIONS)}")
        ftype = spec.get("type", "text")
        if ftype not in (types := field_types()):
            problems.append(f"{where}.type: {ftype!r} not one of {', '.join(types)}")
        pattern = _field_pattern(spec, where, problems)
        required = spec.get("required", False)
        if not isinstance(required, bool):
            problems.append(f"{where}.required: must be true or false")
            required = False
        ocr = _parse_ocr(spec.get("ocr"), where, problems)
        occurrence = _positive_int(spec, "occurrence", where, problems)
        max_gap = spec.get("max_gap", 0.06)
        max_gap = _number(max_gap, f"{where}.max_gap", 0.0, 1.0, problems)
        row = _positive_int(spec, "row", where, problems)
        column = _parse_column(spec.get("column"), region, where, problems)
        until = _parse_until(spec.get("until"), region, where, problems)
        out[key] = FieldSpec(
            key=key,
            anchors=tuple(anchors),
            region=region,
            type=ftype,
            required=required,
            pattern=pattern,
            ocr=ocr,
            occurrence=occurrence,
            max_gap=max_gap,
            row=row,
            column=column,
            until=until,
        )
    return out


def _parse_until(u: Any, region: str, where: str, problems: list[str]) -> tuple[str, ...]:
    if u is None:
        return ()
    if region not in ("below", "table_cell"):
        problems.append(f"{where}.until: only a field with region below or table_cell has it")
        return ()
    phrases = [u] if isinstance(u, str) else u
    if not isinstance(phrases, list) or not all(isinstance(p, str) and p.strip() for p in phrases):
        problems.append(f"{where}.until: must be a string or a list of strings")
        return ()
    return tuple(phrases)


def _parse_column(c: Any, region: str, where: str, problems: list[str]) -> tuple[str, ...]:
    """A grid field names its column header (a string or a list of strings); no other region has
    one."""
    if c is None:
        if region == "grid":
            problems.append(f"{where}.column: required for region grid")
        return ()
    if region != "grid":
        problems.append(f"{where}.column: only a field with region grid has a column")
        return ()
    cols = (c,) if isinstance(c, str) else c
    if not isinstance(cols, (list, tuple)) or not cols:
        problems.append(f"{where}.column: must be a string or a list of strings")
        return ()
    if not all(isinstance(x, str) and x.strip() for x in cols):
        problems.append(f"{where}.column: must be a string or a list of strings")
        return ()
    return tuple(cols)


def _parse_ocr(o: Any, where: str, problems: list[str]) -> OcrHints | None:
    if o is None:
        return None
    if not isinstance(o, dict) or set(o) - {"psm", "whitelist", "confusions"}:
        problems.append(f"{where}.ocr: a mapping of optional psm, whitelist and confusions")
        return None
    psm = o.get("psm", 7)
    if isinstance(psm, bool) or not isinstance(psm, int) or not 0 <= psm <= 13:
        problems.append(f"{where}.ocr.psm: must be an integer 0-13")
        psm = 7
    wl = o.get("whitelist")
    if wl is not None and not isinstance(wl, str):
        problems.append(f"{where}.ocr.whitelist: must be a string")
        wl = None
    return OcrHints(psm, wl, _parse_confusions(o.get("confusions", {}), where, problems))


def _parse_confusions(c: Any, where: str, problems: list[str]) -> tuple[tuple[str, str], ...]:
    if isinstance(c, dict) and all(
        isinstance(k, str) and isinstance(v, str) and k and len(k) == len(v) for k, v in c.items()
    ):
        return tuple(c.items())
    problems.append(f"{where}.ocr.confusions: a mapping of misread to meant, of equal length")
    return ()


def _tolerance(chk: dict[str, Any]) -> Decimal:
    """The ``tolerance`` of a check (default 0); InvalidOperation when it is not a number >= 0."""
    tol = Decimal(str(chk.get("tolerance", 0)))
    if tol < 0:
        raise InvalidOperation
    return tol


def _check_name(chk: dict[str, Any], where: str, names: set[str], problems: list[str]) -> str:
    """The ``name`` of a check; it is added to ``names`` (the ones seen so far)."""
    name = _str(chk, "name", f"{where}.", problems, pattern=_KEY_RE) if "name" in chk else ""
    if not name:
        problems.append(f"{where}.name: required")
    elif name in names:
        problems.append(f"{where}.name: duplicate check name {name!r}")
    names.add(name)
    return name


def _check_expr_fields(
    expr: Expr, fields: dict[str, FieldSpec], where: str, problems: list[str]
) -> None:
    for n in expr.names:
        if n not in fields:
            problems.append(f"{where}.expr: unknown field {n!r}")
        elif not _is_numeric(fields[n]):
            problems.append(
                f"{where}.expr: field {n!r} has type {fields[n].type}; only "
                f"{', '.join(NUMERIC_TYPES)} and digits-only text can be used in arithmetic"
            )


def _is_numeric(spec: FieldSpec) -> bool:
    digits = spec.type == "text" and spec.ocr is not None and spec.ocr.whitelist == DIGITS
    return digits or spec.type in NUMERIC_TYPES


def _with_constants(source: str, constants: Constants, where: str, problems: list[str]) -> str:
    """``source`` with every ``{key}`` replaced by the pack's number."""
    problems.extend(
        f"{where}.expr: unknown constant {key!r} (see {CONSTANTS_FILE})"
        for key in sorted(set(_CONSTANT_RE.findall(source)) - set(constants))
    )
    return _CONSTANT_RE.sub(lambda m: f"{constants.get(m.group(1), Decimal(1)):f}", source)


def _check_exprs(
    chk: dict[str, Any], constants: Constants, where: str, problems: list[str]
) -> tuple[Expr, ...]:
    """The comparisons of a check: ``expr``, or the list ``any_of``; empty when one is wrong."""
    sources = chk.get("any_of")
    if sources is None:
        sources = [chk.get("expr")]
    elif "expr" in chk or not isinstance(sources, list) or len(sources) < 2:
        problems.append(f"{where}.any_of: a list of two or more comparisons, instead of expr")
        return ()
    out: list[Expr] = []
    for source in sources:
        try:
            # not a string: parsed as the empty expression, which is refused the same way
            text = source if isinstance(source, str) else ""
            out.append(parse_expr(_with_constants(text, constants, where, problems)))
        except ExprError as exc:
            problems.append(f"{where}.expr: {exc}")
            return ()
    return tuple(out)


def _parse_checks(
    c: Any, fields: dict[str, FieldSpec], constants: Constants, problems: list[str]
) -> list[CheckSpec]:
    if not isinstance(c, list):
        problems.append("checks: must be a list")
        return []
    out: list[CheckSpec] = []
    names: set[str] = set()
    for i, chk in enumerate(c):
        where = f"checks[{i}]"
        if not isinstance(chk, dict):
            problems.append(f"{where}: must be a mapping")
            continue
        _unknown(chk, _CHECK_KEYS, f"{where}.", problems)
        name = _check_name(chk, where, names, problems)
        exprs = _check_exprs(chk, constants, where, problems)
        if not exprs:
            continue
        for expr in exprs:
            _check_expr_fields(expr, fields, where, problems)
        try:
            tol = _tolerance(chk)
        except InvalidOperation:
            problems.append(f"{where}.tolerance: must be a non-negative number")
            tol = Decimal(0)
        on_fail = chk.get("on_fail", "flag")
        if on_fail not in ON_FAIL:
            problems.append(f"{where}.on_fail: {on_fail!r} not one of {', '.join(ON_FAIL)}")
        when = _check_when(chk.get("when"), fields, where, problems)
        out.append(CheckSpec(name, exprs, tol, on_fail, when))
    return out


def _check_when(
    when: Any, fields: dict[str, FieldSpec], where: str, problems: list[str]
) -> str | None:
    if when is None:
        return None
    if not isinstance(when, str) or when not in fields or fields[when].type != "checkbox":
        problems.append(f"{where}.when: must name a checkbox field of the template")
        return None
    return when
