"""The golden sets: which layouts there are, one document of a layout, the classic set, the full set
(Q11) and the command line (``python -m docscan_bg.samples``)."""

from __future__ import annotations

import argparse
import json
import random
from dataclasses import asdict
from pathlib import Path
from typing import Any

from . import (
    authorities,
    bank,
    cashbook,
    contracts,
    employment,
    foreign,
    loans,
    nra_statement,
    personal,
    personnel,
    registers,
    tills,
    trade,
    transport,
)
from .capture import CAPTURES, make_variant
from .core import (
    DEFAULT_STYLE,
    Builder,
    SampleDoc,
    expected_fields,
    pick_style,
    print_style,
    render_image,
    render_pdf,
)
from .unknown import make_unknown

# The types a return and the first firm files need: the classic set prints them in every variant.
# The later types (TX06 to TX08) get one image per document there and all captures in the full set.
CORE_LAYOUTS: tuple[tuple[str, str], ...] = (
    ("sb_45_1", "label_value"),
    ("sb_45_1", "stacked_table"),
    ("sb_45_5", "standard"),
    ("smetka_izplateni_sumi", "standard"),
    ("invoice", "standard"),
    ("bank_statement", "standard"),
    ("payroll", "standard"),
    ("nra_income_statement", "standard"),
)
VARIANTS = ("clean", "rot_p5", "rot_m5_photo", "blur", "shadow", "noisy_jpeg", "perspective")


# doc types that print a currency after free-standing amounts, in the full set
CURRENCY_LAYOUTS = frozenset(
    {"invoice", "bank_statement", "payroll", "credit_note", "debit_note", "utility_bill"}
)


_BUILDERS: dict[tuple[str, str], Builder] = {
    **personal.BUILDERS,
    **nra_statement.BUILDERS,
    **trade.BUILDERS,
    **bank.BUILDERS,
    **personnel.BUILDERS,
    **tills.BUILDERS,
    **foreign.BUILDERS,
    **employment.BUILDERS,
    **authorities.BUILDERS,
    **contracts.BUILDERS,
    **registers.BUILDERS,
    **loans.BUILDERS,
    **transport.BUILDERS,
    **cashbook.BUILDERS,
}
LAYOUTS: tuple[tuple[str, str], ...] = (
    *CORE_LAYOUTS,
    *(k for k in _BUILDERS if k not in CORE_LAYOUTS),
)


def make_document(
    doc_type: str, layout: str, seed: int, index: int, styled: bool = False
) -> SampleDoc:
    """One document. ``styled`` draws a print style from its own random stream, so the values
    (and the expected fields) are the same with and without it."""
    rng = random.Random(f"{seed}:{doc_type}:{layout}:{index}")
    values_fn, draw_fn = _BUILDERS[(doc_type, layout)]
    values = values_fn(rng)
    style = None
    if styled:
        style = pick_style(
            random.Random(f"{seed}:{doc_type}:{layout}:{index}:style"), doc_type in CURRENCY_LAYOUTS
        )
    with print_style(style or DEFAULT_STYLE):
        pdf = render_pdf(draw_fn(values))
    return SampleDoc(doc_type, layout, expected_fields(values), pdf, style)


_LATER_VARIANTS = ("clean", "rot_m5_photo", "noisy_jpeg")


def generate_set(
    out: Path,
    count: int = 3,
    seed: int = 1,
    variants: tuple[str, ...] = VARIANTS,
    unknown_count: int = 2,
) -> list[dict[str, Any]]:
    """The classic set: every document as PDF and in every one of ``variants`` (none: only PDFs)."""
    plan: list[tuple[str, SampleDoc, tuple[str, ...]]] = []
    for doc_type, layout in LAYOUTS:
        for i in range(count):
            doc = make_document(doc_type, layout, seed, i)
            stem = f"{doc_type}.{layout}.{i:02d}"
            every = (doc_type, layout) in CORE_LAYOUTS or not variants
            plan.append((stem, doc, variants if every else (_LATER_VARIANTS[i % 3],)))
    unknown_variants = tuple(v for v in variants if v in ("clean", "rot_m5_photo", "shadow"))
    for kind in ("prose", "proxy"):
        for i in range(unknown_count):
            doc = make_unknown(kind, seed, i)
            plan.append((f"unknown.{kind}.{i:02d}", doc, unknown_variants))
    return _write_set(out, seed, plan)


FULL_SEED = 2026  # held out: templates were tuned on seeds 1 and 7, the fast set uses 42
FULL_DOCS_PER_LAYOUT = 8
FULL_CAPTURES_PER_DOC = 2
ALL_CAPTURES = (*(v for v in VARIANTS if v != "clean"), *(c.name for c in CAPTURES))


def full_set_plan(docs: int = FULL_DOCS_PER_LAYOUT) -> dict[int, tuple[str, ...]]:
    """Variants per document index: the clean render plus two capture conditions, rotating
    through ``ALL_CAPTURES`` so that 8 documents see each of the 16 conditions once."""
    n = len(ALL_CAPTURES)
    return {
        i: ("clean", *(ALL_CAPTURES[(i * FULL_CAPTURES_PER_DOC + k) % n]
                       for k in range(FULL_CAPTURES_PER_DOC)))
        for i in range(docs)
    }  # fmt: skip


def generate_full_set(
    out: Path, seed: int = FULL_SEED, docs: int = FULL_DOCS_PER_LAYOUT, unknown_count: int = 2
) -> list[dict[str, Any]]:
    """The full golden set (Q11): per layout ``docs`` documents in a random print style, each as
    a PDF, a clean image and two capture conditions (8 documents: 32 pages per layout)."""
    plan_by_index = full_set_plan(docs)
    plan: list[tuple[str, SampleDoc, tuple[str, ...]]] = []
    for doc_type, layout in LAYOUTS:
        for i in range(docs):
            doc = make_document(doc_type, layout, seed, i, styled=True)
            plan.append((f"{doc_type}.{layout}.{i:02d}", doc, plan_by_index[i]))
    for kind in ("prose", "proxy"):
        for i in range(unknown_count):
            doc = make_unknown(kind, seed, i)
            plan.append((f"unknown.{kind}.{i:02d}", doc, plan_by_index[i % docs]))
    return _write_set(out, seed, plan)


def _write_set(
    out: Path, seed: int, plan: list[tuple[str, SampleDoc, tuple[str, ...]]]
) -> list[dict[str, Any]]:
    out.mkdir(parents=True, exist_ok=True)
    manifest: list[dict[str, Any]] = []
    for stem, doc, variants in plan:
        meta = {"doc_type": doc.doc_type, "layout": doc.layout, "fields": doc.expected}
        (out / f"{stem}.json").write_text(
            json.dumps(meta, ensure_ascii=False, indent=2, sort_keys=True), encoding="utf-8"
        )
        (out / f"{stem}.pdf").write_bytes(doc.pdf)
        manifest.append(_entry(stem, doc, f"{stem}.pdf", "pdf", "clean"))
        if not variants:
            continue
        base = render_image(doc.pdf)
        for variant in variants:
            data, ext = make_variant(base, variant, f"{seed}:{stem}:{variant}")
            name = f"{stem}.{variant}.{ext}"
            (out / name).write_bytes(data)
            manifest.append(_entry(stem, doc, name, "image", variant))
    (out / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    return manifest


def _entry(stem: str, doc: SampleDoc, file: str, kind: str, variant: str) -> dict[str, Any]:
    return {
        "file": file,
        "expected": f"{stem}.json",
        "doc_type": doc.doc_type,
        "layout": doc.layout,
        "kind": kind,
        "variant": variant,
        **({"style": asdict(doc.style)} if doc.style is not None else {}),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Generate synthetic Bulgarian tax test documents.")
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--count", type=int, default=3, help="documents per layout")
    ap.add_argument("--seed", type=int, help=f"default 1, or {FULL_SEED} with --full")
    ap.add_argument("--no-images", action="store_true", help="PDFs only")
    ap.add_argument("--full", action="store_true", help="full golden set (Q11)")
    args = ap.parse_args(argv)
    if args.full:
        manifest = generate_full_set(args.out, FULL_SEED if args.seed is None else args.seed)
    else:
        seed = 1 if args.seed is None else args.seed
        manifest = generate_set(args.out, args.count, seed, () if args.no_images else VARIANTS)
    print(f"wrote {len(manifest)} files + manifest.json to {args.out}")
    return 0
