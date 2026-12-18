"""Template scoring: which document type (and layout) is this?

score = (w_title * title_phrases + w_anchor * anchor_layout + w_form * form_number)
        / sum(active weights)  -  PENALTY * negative_phrases
Barcode evidence (w4 in SKILL.md) is not used yet (K09 turns barcodes into fields, see
docscan.pipeline.barcodes); the weight is simply absent.
An answer is accepted only if the best score reaches the template threshold and leads the best
template of a *different* doc_type by the margin; otherwise the result is ``unknown``.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from docscan.pipeline.fuzzy import contains_phrase, find_in_lines, normalise
from docscan.pipeline.templates import Template
from docscan.pipeline.words import PageWords, Word, group_lines

UNKNOWN = "unknown"
W_TITLE, W_ANCHOR, W_FORM = 0.55, 0.45, 0.20
NEGATIVE_PENALTY = 0.5
_ZONES = {"top": (0.0, 0.40), "middle": (0.20, 0.80), "bottom": (0.60, 1.0)}
OFF_ZONE_CREDIT = 0.5


@dataclass(frozen=True)
class TemplateScore:
    doc_type: str
    layout: str
    score: float
    title: float
    anchors: float
    form: float | None
    negative: float


@dataclass(frozen=True)
class Classification:
    doc_type: str  # or "unknown"
    layout: str | None
    score: float
    margin: float
    scores: tuple[TemplateScore, ...] = field(default_factory=tuple)  # best first

    def candidates(self, doc_type: str) -> list[TemplateScore]:
        return [s for s in self.scores if s.doc_type == doc_type]


def score_template(template: Template, pages: list[PageWords]) -> TemplateScore:
    cfg = template.classify
    page_lines = [group_lines(p.words) for p in pages]
    flat: list[list[Word]] = [line for lines in page_lines for line in lines]

    title = _fraction(cfg.title_phrases, flat, cfg.max_edit_distance)
    negative = _fraction(cfg.negative_phrases, flat, cfg.max_edit_distance)

    anchor_total = 0.0
    for a in cfg.anchors:
        lo, hi = _ZONES[a.zone]
        best = 0.0
        for lines in page_lines:
            for m in find_in_lines(lines, a.text, cfg.max_edit_distance):
                cy = sum(w.cy for w in m.words) / len(m.words)
                best = max(best, 1.0 if lo <= cy <= hi else OFF_ZONE_CREDIT)
        anchor_total += best
    anchors = anchor_total / len(cfg.anchors) if cfg.anchors else None

    form = _form_number(cfg.form_number, flat) if cfg.form_number else None

    parts = [(W_TITLE, title)]
    if anchors is not None:
        parts.append((W_ANCHOR, anchors))
    if form is not None:
        parts.append((W_FORM, form))
    raw = sum(w * s for w, s in parts) / sum(w for w, _ in parts)
    score = max(0.0, raw - NEGATIVE_PENALTY * negative)
    return TemplateScore(
        template.doc_type,
        template.layout,
        round(score, 4),
        round(title, 4),
        round(anchors or 0.0, 4),
        None if form is None else round(form, 4),
        round(negative, 4),
    )


def classify(templates: list[Template], pages: list[PageWords]) -> Classification:
    by_key = {(t.doc_type, t.layout): t for t in templates}
    scores = sorted(
        (score_template(t, pages) for t in templates),
        key=lambda s: (-s.score, s.doc_type, s.layout),
    )
    if not scores:
        return Classification(UNKNOWN, None, 0.0, 0.0, ())
    best = scores[0]
    rivals = [s.score for s in scores if s.doc_type != best.doc_type]
    margin = best.score - (rivals[0] if rivals else 0.0)
    cfg = by_key[(best.doc_type, best.layout)].classify
    if best.score >= cfg.threshold and margin >= cfg.margin:
        return Classification(
            best.doc_type, best.layout, best.score, round(margin, 4), tuple(scores)
        )
    return Classification(UNKNOWN, None, best.score, round(margin, 4), tuple(scores))


def _fraction(phrases: tuple[str, ...], lines: list[list[Word]], max_distance: int) -> float:
    if not phrases:
        return 0.0
    hits = sum(1 for p in phrases if contains_phrase(lines, p, max_distance))
    return hits / len(phrases)


def _form_number(form: str, lines: list[list[Word]]) -> float:
    """Looks for 'Образец <number>' (the number exactly, the word fuzzily)."""
    digits = normalise(form)
    for line in lines:
        for i, w in enumerate(line[:-1]):
            if normalise(w.text) in ("образец", "обр") and normalise(line[i + 1].text) == digits:
                return 1.0
    return 0.0
