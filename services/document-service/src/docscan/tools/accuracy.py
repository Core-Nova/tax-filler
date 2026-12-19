"""Milestone accuracy check (L15): every supported document type through the real scan path.

    uv run python -m docscan.tools.accuracy [--dir DIR] [--seed S] [--workers W] [--out build]

Without --dir the full synthetic set (the adapter's ``samples --full``, run as a child
process: every layout as a text-layer PDF, a clean image and two capture conditions, random print
styles; fictional people and companies only) is generated into a temporary
directory. Each page goes through ``scan`` (the
function the worker calls, real Tesseract) and the result is reduced to what the worker publishes
to filing-service in the ``extracted`` event (``EVENT_FIELD_KEYS``): that projection is what is
compared with the generator's expected values. Per document type: classification accuracy, field
exact match, pages that need manual review (status other than ``ok``; the ``unknown`` prose pages
are not counted, they are meant to be unknown), pages read exactly, and the
fields that most often fail. Writes ``accuracy.json`` and ``accuracy.md`` under --out (default
``build/``, git-ignored; relative to this service). Exit code 1 if a wrong value was extracted
with high confidence.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from docscan.pipeline.adapters import current_adapter
from docscan.pipeline.engine import ScanResult, scan
from docscan.pipeline.golden import HIGH_CONFIDENCE, layout_of, variant_of
from docscan.pipeline.ocr import OcrError

EVENT_FIELD_KEYS = ("key", "type", "value", "confidence", "page", "bbox", "checks")
SERVICE_ROOT = Path(__file__).resolve().parents[3]


def published_fields(result: ScanResult) -> dict[str, Any]:
    """The fields as the ``extracted`` event carries them (see events/worker.py)."""
    return {
        key: {k: f.to_dict().get(k) for k in EVENT_FIELD_KEYS} for key, f in result.fields.items()
    }


def score_page(entry: dict[str, Any], directory: Path) -> dict[str, Any]:
    expected = json.loads((directory / entry["expected"]).read_text(encoding="utf-8"))["fields"]
    page: dict[str, Any] = {
        "file": entry["file"],
        "doc_type": entry["doc_type"],
        "layout": layout_of(entry),
        "variant": variant_of(entry),
        "expected": len(expected),
        "correct": 0,
        "wrong_high": 0,
        "failed_keys": [],
    }
    try:
        result = scan((directory / entry["file"]).read_bytes(), entry["file"])
    except OcrError:
        raise  # the engine is missing or broken on this host: no numbers are better than wrong ones
    except Exception as exc:  # a crash on one page is a miss, never silently dropped
        page.update(classified=None, status="error", failed_keys=sorted(expected), error=str(exc))
        return page
    sent = published_fields(result)
    page.update(classified=result.doc_type, status=result.status)
    for key, want in expected.items():
        got = sent.get(key)
        if got is not None and got["value"] == want:
            page["correct"] += 1
        else:
            page["failed_keys"].append(key)
    page["wrong_high"] = sum(
        1
        for key, got in sent.items()
        if got["confidence"] >= HIGH_CONFIDENCE and got["value"] != expected.get(key)
    )
    return page


def _rate(a: int, b: int) -> float | None:
    return round(a / b, 4) if b else None


def summarise(pages: list[dict[str, Any]], key: str) -> dict[str, dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for p in pages:
        groups[p[key]].append(p)
    out: dict[str, dict[str, Any]] = {}
    for name in sorted(groups):
        g = groups[name]
        exact = sum(1 for p in g if p["classified"] == p["doc_type"] and not p["failed_keys"])
        failed = Counter(k for p in g for k in p["failed_keys"])
        out[name] = {
            "pages": len(g),
            "classification_accuracy": _rate(
                sum(p["classified"] == p["doc_type"] for p in g), len(g)
            ),
            "field_accuracy": _rate(sum(p["correct"] for p in g), sum(p["expected"] for p in g)),
            "fields": sum(p["expected"] for p in g),
            "needs_review": sum(1 for p in g if p["status"] != "ok" and p["doc_type"] != "unknown"),
            "pages_read_exactly": exact,
            "wrong_high_confidence": sum(p["wrong_high"] for p in g),
            "worst_fields": [{"key": k, "misses": n} for k, n in failed.most_common(5)],
        }
    return out


def evaluate(directory: Path, workers: int = 4) -> dict[str, Any]:
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        pages = list(pool.map(lambda e: score_page(e, directory), manifest))
    return {
        "date": datetime.now(UTC).date().isoformat(),
        "pages": len(pages),
        "by_doc_type": summarise(pages, "doc_type"),
        "by_layout": summarise(pages, "layout"),
        "by_variant": summarise(pages, "variant"),
        "overall": summarise([{**p, "all": "all"} for p in pages], "all")["all"],
        "failures": [
            {k: p[k] for k in ("file", "classified", "status", "failed_keys")}
            for p in pages
            if p["failed_keys"] or p["classified"] != p["doc_type"]
        ],
    }


def _pct(v: float | None) -> str:
    return "-" if v is None else f"{v * 100:.1f}%"


def _row(name: str, s: dict[str, Any]) -> str:
    return (
        f"| `{name}` | {s['pages']} | {_pct(s['classification_accuracy'])} "
        f"| {_pct(s['field_accuracy'])} | {s['needs_review']} | {s['pages_read_exactly']} "
        f"| {s['wrong_high_confidence']} |"
    )


def to_markdown(report: dict[str, Any]) -> str:
    head = [
        "| Group | Pages | Classification | Fields exact | Needs review | Read exactly "
        "| Wrong, high conf. |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    lines = [
        f"# Accuracy on the synthetic set ({report['date']})",
        "",
        "## By document type",
        "",
        *head,
    ]
    lines += [_row(n, s) for n, s in report["by_doc_type"].items()]
    lines += [_row("all", report["overall"]), "", "## By layout", "", *head]
    lines += [_row(n, s) for n, s in report["by_layout"].items()]
    lines += ["", "## By capture condition", "", *head]
    lines += [_row(n, s) for n, s in report["by_variant"].items()]
    lines += ["", "## Most-missed fields", ""]
    for name, s in report["by_doc_type"].items():
        worst = ", ".join(f"{w['key']} ({w['misses']})" for w in s["worst_fields"]) or "none"
        lines.append(f"- `{name}`: {worst}")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Accuracy of the scan pipeline on the synthetic set.")
    ap.add_argument("--dir", type=Path, help="existing sample directory (with manifest.json)")
    ap.add_argument("--seed", type=int, default=None, help="seed of the generated full set")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--out", type=Path, default=SERVICE_ROOT / "build")
    args = ap.parse_args(argv)
    if args.dir:
        report = evaluate(args.dir, args.workers)
    else:
        generator = f"docscan_{current_adapter().country.lower()}.samples"  # the country adapter
        cmd = [sys.executable, "-m", generator, "--full"]
        if args.seed is not None:
            cmd += ["--seed", str(args.seed)]
        with tempfile.TemporaryDirectory(prefix="docscan-accuracy-") as tmp:
            subprocess.run([*cmd, "--out", tmp], check=True, capture_output=True)  # noqa: S603,RUF100
            report = evaluate(Path(tmp), args.workers)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "accuracy.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    (args.out / "accuracy.md").write_text(to_markdown(report), encoding="utf-8")
    print(to_markdown(report))
    return 1 if report["overall"]["wrong_high_confidence"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
