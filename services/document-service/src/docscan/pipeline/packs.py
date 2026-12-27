"""Document templates come from the rule packs (CY13):
``<packs>/<CC>/<YYYY>/templates/<doc_type>/<layout>.yaml``.

The packs root is ``DOCSCAN_PACKS``; unset, it is the repository's pack folder (tax-engine's
resources, ``services/tax-engine/src/main/resources/rulepacks``), found relative to this service so
a checkout works on any machine. The image sets it: the Dockerfile copies only the packs'
templates. Packs move to a bundle store in CY07; only this module changes then.

A template says which tax years its layout serves (``validYears``: a list of years, or ``any`` for
a layout that does not change with the tax year, such as an invoice; without it, its pack's year).
``templates_for(country, year)`` gives the templates of a country that serve a year; when two packs
carry the same ``doc_type``/``layout`` for that year, the pack of that very year wins, else the
newest pack. ``any`` templates serve every year. A year no dated template serves (a case of a year
without a pack) is read as the newest pack's year, so the document is still read and filing's year
check flags it, as before CY13.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, replace
from functools import lru_cache
from pathlib import Path

from docscan.pipeline.templates import CONSTANTS_FILE, Template, load_templates

PACKS_ENV = "DOCSCAN_PACKS"
TEMPLATES_DIR = "templates"
_COUNTRY_RE = re.compile(r"^[A-Z]{2}$")
_YEAR_RE = re.compile(r"^\d{4}$")


@dataclass(frozen=True)
class PackTemplates:
    """The templates folder of one pack."""

    country: str
    year: int
    directory: Path


def repo_packs_root() -> Path:
    """The pack folder of the repository: tax-engine's resources, beside this service."""
    return (
        Path(__file__).resolve().parents[4]
        / "tax-engine"
        / "src"
        / "main"
        / "resources"
        / "rulepacks"
    )


def packs_root() -> Path:
    env = os.environ.get(PACKS_ENV)
    return Path(env) if env else repo_packs_root()


def pack_template_dirs(country: str, root: Path | None = None) -> tuple[PackTemplates, ...]:
    """The packs of ``country`` that have templates, oldest year first."""
    base = (root or packs_root()) / country.upper()
    if not _COUNTRY_RE.match(country.upper()) or not base.is_dir():
        return ()
    found = [
        PackTemplates(country.upper(), int(d.name), d / TEMPLATES_DIR)
        for d in base.iterdir()
        if _YEAR_RE.match(d.name) and (d / TEMPLATES_DIR).is_dir()
    ]
    return tuple(sorted(found, key=lambda p: p.year))


def pack_template_files(country: str, root: Path | None = None) -> tuple[tuple[str, Path], ...]:
    """Every loadable template file of a country's packs as
    (``<YYYY>/templates/<doc_type>/<file>``, path), in name order, after the numbers their checks
    use (``constants.yaml``): what the template set version is computed over."""
    out: list[tuple[str, Path]] = []
    for pack in pack_template_dirs(country, root):
        numbers = pack.directory / CONSTANTS_FILE
        if numbers.is_file():
            out.append((f"{pack.year}/{TEMPLATES_DIR}/{CONSTANTS_FILE}", numbers))
        out.extend(
            (f"{pack.year}/{TEMPLATES_DIR}/{p.parent.name}/{p.name}", p)
            for p in sorted(pack.directory.glob("*/*.yaml"))
            if not p.name.endswith(".example.yaml")
        )
    return tuple(out)


def country_templates(country: str, root: Path | None = None) -> tuple[Template, ...]:
    """Every template of every pack of a country, each with ``valid_years`` filled in (the pack's
    year when the template names none and is not ``any_year``) and ``pack_year`` set. Loaded once
    per country and root."""
    return _country_templates(country.upper(), (root or packs_root()).resolve())


@lru_cache(maxsize=8)
def _country_templates(country: str, root: Path) -> tuple[Template, ...]:
    out: list[Template] = []
    for pack in pack_template_dirs(country, root):
        for t in load_templates(pack.directory):
            years = () if t.any_year else (t.valid_years or (pack.year,))
            out.append(replace(t, valid_years=years, pack_year=pack.year))
    return tuple(out)


def templates_for(country: str, year: int | None, root: Path | None = None) -> tuple[Template, ...]:
    """The templates of ``country`` that serve tax year ``year`` (None: the newest pack's year),
    one per ``doc_type``/``layout``. Empty only when the country has no templates at all."""
    every = country_templates(country, root)
    if not every:
        return ()
    newest = max(t.pack_year for t in every)
    wanted = newest if year is None else year
    # no dated layout serves the year: its dated templates are the newest pack's
    dated = wanted if any(wanted in t.valid_years for t in every) else newest
    serving = [t for t in every if t.any_year or dated in t.valid_years]
    return _one_per_layout(serving, wanted)


def _one_per_layout(templates: list[Template], year: int) -> tuple[Template, ...]:
    """The pack of ``year`` itself wins, then the newest pack; order is doc_type, layout. (Two
    templates of one pack never share a doc_type/layout: ``load_templates`` refuses that.)"""
    best: dict[tuple[str, str], Template] = {}
    for t in templates:
        key = (t.doc_type, t.layout)
        held = best.get(key)
        if held is None or _rank(t, year) > _rank(held, year):
            best[key] = t
    return tuple(best[k] for k in sorted(best))


def _rank(t: Template, year: int) -> tuple[bool, int]:
    return (t.pack_year == year, t.pack_year)
