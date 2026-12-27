"""Template scoring: which document type (and layout) is this?

score = (w_title * title_phrases + w_anchor * anchor_layout + w_form * form_number)
        / sum(active weights)  -  PENALTY * negative_phrases
A template's negative phrases count as hits out of at most ``NEGATIVE_FULL``: with a longer list
(many types that look alike) three hits take the whole penalty, however many phrases it names.
A template with none of its title phrases on the page cannot be the answer; its anchors are looked
for only when they could still change the decision (``_decided``), which keeps the time per page
flat as the number of templates grows.
Barcode evidence (w4 in SKILL.md) is not used yet (K09 turns barcodes into fields, see
docscan.pipeline.barcodes); the weight is simply absent.
An answer is accepted only if the best score reaches the template threshold and leads the best
template of a *different* doc_type by the margin; otherwise the result is ``unknown``.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field

from docscan.pipeline.fuzzy import contains_phrase, find_in_lines, normalise
from docscan.pipeline.templates import AnchorSpec, ClassifyConfig, Template
from docscan.pipeline.words import PageWords, Word, group_lines

UNKNOWN = "unknown"
W_TITLE, W_ANCHOR, W_FORM = 0.55, 0.45, 0.20
NEGATIVE_PENALTY = 0.5
NEGATIVE_FULL = 3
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


@dataclass(frozen=True)
class _PageLines:
    """The word lines of a document, grouped once for all templates."""

    pages: tuple[list[list[Word]], ...]
    flat: list[list[Word]]


def _page_lines(pages: list[PageWords]) -> _PageLines:
    grouped = tuple(group_lines(p.words) for p in pages)
    return _PageLines(grouped, [line for lines in grouped for line in lines])


def score_template(template: Template, pages: list[PageWords]) -> TemplateScore:
    return _score(template, _page_lines(pages))


def _score(template: Template, text: _PageLines, title: float | None = None) -> TemplateScore:
    cfg = template.classify
    if title is None:
        title = _fraction(cfg.title_phrases, text.flat, cfg.max_edit_distance)
    negative = _negative(cfg, text.flat)
    anchors = _anchors(cfg, text) if cfg.anchors else None
    form = _form_number(cfg.form_number, text.flat) if cfg.form_number else None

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


def classify(templates: Sequence[Template], pages: list[PageWords]) -> Classification:
    text = _page_lines(pages)
    titled: list[TemplateScore] = []
    untitled: list[Template] = []
    for t in templates:
        title = _fraction(t.classify.title_phrases, text.flat, t.classify.max_edit_distance)
        if title > 0.0:
            titled.append(_score(t, text, title))
        else:
            untitled.append(t)
    if untitled and not _decided(templates, titled, untitled):
        titled += [_score(t, text, 0.0) for t in untitled]
    return _decide(templates, titled)


def _untitled_limit(cfg: ClassifyConfig) -> float:
    """The best score of a template without any of its title phrases on the page."""
    rest = (W_ANCHOR if cfg.anchors else 0.0) + (W_FORM if cfg.form_number else 0.0)
    return rest / (W_TITLE + rest)


def _decided(
    templates: Sequence[Template], titled: list[TemplateScore], untitled: list[Template]
) -> bool:
    """Whether the answer is the same whatever the templates without a title phrase score."""
    found = _decide(templates, titled)
    if found.doc_type == UNKNOWN:
        return False
    margin = _config(templates, found.scores[0]).margin
    return all(found.score - _untitled_limit(t.classify) >= margin for t in untitled)


def _config(templates: Sequence[Template], score: TemplateScore) -> ClassifyConfig:
    return next(
        t.classify for t in templates if (t.doc_type, t.layout) == (score.doc_type, score.layout)
    )


def _decide(templates: Sequence[Template], found: list[TemplateScore]) -> Classification:
    scores = sorted(found, key=lambda s: (-s.score, s.doc_type, s.layout))
    if not scores:
        return Classification(UNKNOWN, None, 0.0, 0.0, ())
    best = scores[0]
    rivals = [s.score for s in scores if s.doc_type != best.doc_type]
    margin = best.score - (rivals[0] if rivals else 0.0)
    cfg = _config(templates, best)
    if best.score >= cfg.threshold and margin >= cfg.margin:
        return Classification(
            best.doc_type, best.layout, best.score, round(margin, 4), tuple(scores)
        )
    return Classification(UNKNOWN, None, best.score, round(margin, 4), tuple(scores))


def _anchors(cfg: ClassifyConfig, text: _PageLines) -> float:
    return sum(_anchor_credit(a, text, cfg.max_edit_distance) for a in cfg.anchors) / len(
        cfg.anchors
    )


def _anchor_credit(anchor: AnchorSpec, text: _PageLines, max_distance: int) -> float:
    lo, hi = _ZONES[anchor.zone]
    best = 0.0
    for lines in text.pages:
        for m in find_in_lines(lines, anchor.text, max_distance):
            cy = sum(w.cy for w in m.words) / len(m.words)
            best = max(best, 1.0 if lo <= cy <= hi else OFF_ZONE_CREDIT)
    return best


def _negative(cfg: ClassifyConfig, lines: list[list[Word]]) -> float:
    if not cfg.negative_phrases:
        return 0.0
    hits = sum(1 for p in cfg.negative_phrases if contains_phrase(lines, p, cfg.max_edit_distance))
    return min(1.0, hits / min(len(cfg.negative_phrases), NEGATIVE_FULL))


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
