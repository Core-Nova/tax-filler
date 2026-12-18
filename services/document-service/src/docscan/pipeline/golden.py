"""Golden-set evaluation.

    python -m docscan.pipeline.golden [--dir DIR] [--count N] [--seed S] [--workers W] [--json]

Without --dir a fresh synthetic set (the scanner adapter's ``generate_samples``) is generated
into a temporary directory (the set is cheap to regenerate and deterministic, so it is not
committed; see tests/fixtures for the small fixtures that are). Reports, per doc type and per
input group (clean text-layer PDFs, clean images, degraded images): classification accuracy, field
accuracy, and the rate of WRONG VALUE WITH HIGH CONFIDENCE (confidence >= 0.9 but value !=
expected), the metric that matters most. Also per layout (``doc_type/layout``: pages and field-level
exact match over all its pages) and per capture variant.

The full golden set (Q11, at least 30 pages per layout) comes from the Bulgarian generator:

    python -m docscan_bg.samples --full --out DIR && python -m docscan.pipeline.golden --dir DIR
"""

from __future__ import annotations

import argparse
import json
import statistics
import tempfile
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from docscan.pipeline.adapters import current_adapter
from docscan.pipeline.engine import ScanResult, scan

HIGH_CONFIDENCE = 0.9
GROUPS = ("clean_pdf", "clean_image", "degraded_image")


@dataclass
class Counts:
    docs: int = 0
    cls_correct: int = 0
    false_ident: int = 0  # a supported type was returned, but the wrong one
    fields_expected: int = 0
    fields_correct: int = 0
    fields_high: int = 0  # extracted with confidence >= 0.9
    wrong_high: int = 0  # ...and wrong
    errors: int = 0
    seconds: list[float] = field(default_factory=list)

    def add(self, other: Counts) -> None:
        for name in ("docs", "cls_correct", "false_ident", "fields_expected", "fields_correct",
                     "fields_high", "wrong_high", "errors"):  # fmt: skip
            setattr(self, name, getattr(self, name) + getattr(other, name))
        self.seconds.extend(other.seconds)

    def summary(self) -> dict[str, Any]:
        secs = sorted(self.seconds)
        p95 = secs[min(len(secs) - 1, int(len(secs) * 0.95))] if secs else None
        return {
            "docs": self.docs,
            "classification_accuracy": _rate(self.cls_correct, self.docs),
            "false_identification": _rate(self.false_ident, self.docs),
            "field_accuracy": _rate(self.fields_correct, self.fields_expected),
            "wrong_high_confidence": self.wrong_high,
            "wrong_high_confidence_rate": _rate(self.wrong_high, self.fields_expected),
            "high_confidence_fields": self.fields_high,
            "errors": self.errors,
            "mean_seconds": round(statistics.fmean(secs), 2) if secs else None,
            "p95_seconds": round(p95, 2) if p95 is not None else None,
        }


def group_of(entry: dict[str, Any]) -> str:
    if entry["kind"] == "pdf":
        return "clean_pdf"
    return "clean_image" if entry["variant"] == "clean" else "degraded_image"


def layout_of(entry: dict[str, Any]) -> str:
    return f"{entry['doc_type']}/{entry.get('layout', '')}"


def variant_of(entry: dict[str, Any]) -> str:
    return "pdf" if entry["kind"] == "pdf" else entry["variant"]


def score_one(result: ScanResult | None, expected: dict[str, Any], doc_type: str) -> Counts:
    c = Counts(docs=1)
    if result is None:
        c.errors = 1
        c.fields_expected = len(expected)
        return c
    c.cls_correct = int(result.doc_type == doc_type)
    c.false_ident = int(result.doc_type not in (doc_type, "unknown"))
    for key, want in expected.items():
        got = result.fields.get(key)
        c.fields_expected += 1
        if got is not None and got.value == want:
            c.fields_correct += 1
    for key, got in result.fields.items():
        if got.confidence >= HIGH_CONFIDENCE:
            c.fields_high += 1
            if key not in expected or got.value != expected[key]:
                c.wrong_high += 1
    return c


def run_one(directory: Path, entry: dict[str, Any]) -> tuple[Counts, list[str]]:
    expected = json.loads((directory / entry["expected"]).read_text(encoding="utf-8"))["fields"]
    data = (directory / entry["file"]).read_bytes()
    start = time.perf_counter()
    notes: list[str] = []
    try:
        result: ScanResult | None = scan(data, entry["file"])
    except Exception as exc:
        result = None
        notes.append(f"{entry['file']}: ERROR {exc}")
    counts = score_one(result, expected, entry["doc_type"])
    counts.seconds.append(time.perf_counter() - start)
    if result is not None:
        if result.doc_type != entry["doc_type"]:
            notes.append(
                f"{entry['file']}: classified {result.doc_type}, expected {entry['doc_type']}"
            )
        for key, got in result.fields.items():
            if got.confidence >= HIGH_CONFIDENCE and got.value != expected.get(key):
                notes.append(
                    f"{entry['file']}: WRONG HIGH-CONF {key}={got.value!r} "
                    f"(want {expected.get(key)!r}, conf {got.confidence})"
                )
    return counts, notes


def evaluate(directory: Path, workers: int = 8) -> dict[str, Any]:
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        outcomes = list(pool.map(lambda e: run_one(directory, e), manifest))
    by_type_group: dict[tuple[str, str], Counts] = defaultdict(Counts)
    by_group: dict[str, Counts] = defaultdict(Counts)
    by_layout: dict[str, Counts] = defaultdict(Counts)
    by_variant: dict[str, Counts] = defaultdict(Counts)
    overall = Counts()
    notes: list[str] = []
    for entry, (counts, n) in zip(manifest, outcomes, strict=True):
        by_type_group[(entry["doc_type"], group_of(entry))].add(counts)
        by_group[group_of(entry)].add(counts)
        by_layout[layout_of(entry)].add(counts)
        by_variant[variant_of(entry)].add(counts)
        overall.add(counts)
        notes.extend(n)
    return {
        "overall": overall.summary(),
        "by_group": {g: by_group[g].summary() for g in GROUPS if g in by_group},
        "by_doc_type": {
            t: {g: by_type_group[(t, g)].summary() for g in GROUPS if (t, g) in by_type_group}
            for t in sorted({k[0] for k in by_type_group})
        },
        "by_layout": {k: by_layout[k].summary() for k in sorted(by_layout)},
        "by_variant": {k: by_variant[k].summary() for k in sorted(by_variant)},
        "notes": sorted(notes),
    }


def _rate(a: int, b: int) -> float | None:
    return round(a / b, 4) if b else None


def _pct(v: float | None) -> str:
    return "-" if v is None else f"{v * 100:6.1f}%"


def format_report(report: dict[str, Any]) -> str:
    lines = [
        f"{'doc type':26}{'group':16}{'docs':>5}{'class':>9}{'field':>9}{'wrongHC':>9}{'p95 s':>7}"
    ]
    for t, groups in report["by_doc_type"].items():
        for g, s in groups.items():
            lines.append(
                f"{t:26}{g:16}{s['docs']:>5}{_pct(s['classification_accuracy']):>9}"
                f"{_pct(s['field_accuracy']):>9}{s['wrong_high_confidence']:>9}"
                f"{s['p95_seconds'] if s['p95_seconds'] is not None else '-':>7}"
            )
    lines += ["", f"{'layout or variant':42}{'pages':>6}{'class':>9}{'field':>9}{'wrongHC':>9}"]
    for k, s in [*report.get("by_layout", {}).items(), *report.get("by_variant", {}).items()]:
        lines.append(
            f"{k:42}{s['docs']:>6}{_pct(s['classification_accuracy']):>9}"
            f"{_pct(s['field_accuracy']):>9}{s['wrong_high_confidence']:>9}"
        )
    lines.append("")
    for g, s in report["by_group"].items():
        lines.append(
            f"{'ALL':26}{g:16}{s['docs']:>5}{_pct(s['classification_accuracy']):>9}"
            f"{_pct(s['field_accuracy']):>9}{s['wrong_high_confidence']:>9}"
            f"{s['p95_seconds'] if s['p95_seconds'] is not None else '-':>7}"
        )
    o = report["overall"]
    lines += [
        "",
        f"overall: {o['docs']} documents, "
        f"classification {_pct(o['classification_accuracy']).strip()}, "
        f"false identification {_pct(o['false_identification']).strip()}, "
        f"fields {_pct(o['field_accuracy']).strip()}, "
        f"WRONG VALUE WITH HIGH CONFIDENCE: {o['wrong_high_confidence']} "
        f"of {o['high_confidence_fields']} high-confidence fields",
    ]
    if report["notes"]:
        lines += ["", "details:", *[f"  {n}" for n in report["notes"]]]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Run the pipeline over a golden set.")
    ap.add_argument("--dir", type=Path, help="existing sample directory (with manifest.json)")
    ap.add_argument("--count", type=int, default=3, help="documents per layout when generating")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--json", action="store_true", help="print the report as JSON")
    args = ap.parse_args(argv)
    if args.dir:
        report = evaluate(args.dir, args.workers)
    else:
        with tempfile.TemporaryDirectory(prefix="docscan-golden-") as tmp:
            current_adapter().generate_samples(Path(tmp), args.count, args.seed)
            report = evaluate(Path(tmp), args.workers)
    print(json.dumps(report, ensure_ascii=False, indent=1) if args.json else format_report(report))
    return 1 if report["overall"]["wrong_high_confidence"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
