#!/usr/bin/env python3
"""Code-shape check for Python (docs/engineering/code-guidelines.md section 2).

Reports functions longer than 120 lines (signature to last line, blanks and comments included)
and `def` / `async def` nested inside another function. Violations already listed in the baseline
file are tolerated; any new one fails the run (exit 1). Standard library only.

    python scripts/check-code-shape.py [--root DIR] [--baseline FILE] [--update-baseline]

Defaults: root services/document-service (src and tests), baseline
services/document-service/code-shape-baseline.txt. Baseline lines look like
`long-function src/docscan/x.py::Class.method` and `nested-function src/docscan/x.py::outer.inner`;
they carry no line numbers, so edits elsewhere in a file do not invalidate them.
"""

from __future__ import annotations

import argparse
import ast
import sys
from pathlib import Path

MAX_LINES = 120
SKIP_DIRS = {".venv", "__pycache__", "build", "dist", "node_modules", ".pytest_cache", ".ruff_cache"}
FUNCTION_NODES = (ast.FunctionDef, ast.AsyncFunctionDef)


def source_files(root: Path) -> list[Path]:
    """Python files under root, skipping virtualenvs and caches."""
    return sorted(p for p in root.rglob("*.py") if not SKIP_DIRS & set(p.relative_to(root).parts))


def scan_tree(tree: ast.AST, rel: str) -> list[str]:
    """Violation keys for one parsed module."""
    found: list[str] = []
    visit(tree, rel, [], False, found)
    return found


def visit(node: ast.AST, rel: str, scope: list[str], in_function: bool, found: list[str]) -> None:
    """Walk the tree, tracking the dotted scope name and whether we are inside a function."""
    for child in ast.iter_child_nodes(node):
        if isinstance(child, FUNCTION_NODES):
            path = ".".join([*scope, child.name])
            if in_function:
                found.append(f"nested-function {rel}::{path}")
            length = (child.end_lineno or child.lineno) - child.lineno + 1
            if length > MAX_LINES:
                found.append(f"long-function {rel}::{path}")
            visit(child, rel, [*scope, child.name], True, found)
        elif isinstance(child, ast.ClassDef):
            visit(child, rel, [*scope, child.name], False, found)
        else:
            visit(child, rel, scope, in_function, found)


def scan(root: Path) -> list[str]:
    """All violation keys under root, sorted and de-duplicated."""
    found: set[str] = set()
    for path in source_files(root):
        rel = path.relative_to(root).as_posix()
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        found.update(scan_tree(tree, rel))
    return sorted(found)


def read_baseline(path: Path) -> set[str]:
    """Baseline keys; blank lines and # comments are ignored."""
    if not path.exists():
        return set()
    lines = (line.strip() for line in path.read_text(encoding="utf-8").splitlines())
    return {line for line in lines if line and not line.startswith("#")}


def main() -> int:
    repo = Path(__file__).resolve().parent.parent
    default_root = repo / "services" / "document-service"
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--root", type=Path, default=default_root)
    parser.add_argument("--baseline", type=Path, default=default_root / "code-shape-baseline.txt")
    parser.add_argument("--update-baseline", action="store_true", help="rewrite the baseline from today's violations")
    args = parser.parse_args()

    found = scan(args.root)
    if args.update_baseline:
        header = "# Existing code-shape violations; may only shrink. Update: python scripts/check-code-shape.py --update-baseline\n"
        args.baseline.write_text(header + "".join(f"{key}\n" for key in found), encoding="utf-8")
        print(f"baseline written: {len(found)} violations")
        return 0

    baseline = read_baseline(args.baseline)
    new = [key for key in found if key not in baseline]
    fixed = sorted(baseline - set(found))
    for key in new:
        print(f"NEW  {key}")
    for key in fixed:
        print(f"GONE {key} (remove it from the baseline)")
    print(f"{len(found)} violations, {len(baseline)} in baseline, {len(new)} new, {len(fixed)} fixed")
    return 1 if new else 0


if __name__ == "__main__":
    sys.exit(main())
