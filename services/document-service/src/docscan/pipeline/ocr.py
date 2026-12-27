"""Tesseract (local, via subprocess) returning the common word model."""

from __future__ import annotations

import csv
import io
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Self

import cv2
import numpy as np

from docscan.pipeline.adapters import current_adapter
from docscan.pipeline.templates import OcrHints
from docscan.pipeline.words import PageWords, Word

WINDOWS_DEFAULT = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
TIMEOUT_S = 120
# The repo tessdata dir has no configs/ folder, so ask for TSV output via the variable.
_TSV = ("-c", "tessedit_create_tsv=1")


class OcrError(RuntimeError):
    @classmethod
    def tesseract_missing(cls, command: object) -> Self:
        return cls(f"tesseract not found ({command}); set TESSERACT_CMD")

    @classmethod
    def tesseract_failed(cls, stderr: bytes) -> Self:
        return cls(f"tesseract failed: {stderr.decode('utf-8', 'replace')[:300]}")

    @classmethod
    def not_encodable(cls) -> Self:
        return cls("could not encode image")


def tesseract_cmd() -> str:
    env = os.environ.get("TESSERACT_CMD")
    if env:
        return env
    found = shutil.which("tesseract")
    if found:
        return found
    if sys.platform == "win32" and Path(WINDOWS_DEFAULT).exists():
        return WINDOWS_DEFAULT
    return "tesseract"


def tessdata_dir() -> Path:
    env = os.environ.get("TESSDATA_DIR")
    return Path(env) if env else Path(__file__).resolve().parents[3] / "tessdata"


def missing_languages() -> list[str]:
    """The language files the scanner reads with that are not in ``tessdata_dir()``: the adapter's
    languages and ``osd`` (page orientation). They are not versioned (``pnpm ocr:data``)."""
    wanted = [*current_adapter().ocr_languages.split("+"), "osd"]
    return [name for name in wanted if not (tessdata_dir() / f"{name}.traineddata").is_file()]


def _run(args: list[str], png: bytes) -> str:
    env = dict(os.environ, OMP_THREAD_LIMIT="1")  # deterministic, and safe to run in parallel
    try:
        proc = subprocess.run(
            [tesseract_cmd(), "stdin", "stdout", "--tessdata-dir", str(tessdata_dir()), *args],
            input=png,
            capture_output=True,
            timeout=TIMEOUT_S,
            env=env,
            check=False,
        )
    except FileNotFoundError as exc:
        raise OcrError.tesseract_missing(tesseract_cmd()) from exc
    if proc.returncode != 0:
        raise OcrError.tesseract_failed(proc.stderr)
    return proc.stdout.decode("utf-8", "replace")


def _png(img: np.ndarray) -> bytes:
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise OcrError.not_encodable()
    return buf.tobytes()


def parse_tsv(tsv: str, page: int, width: int, height: int) -> list[Word]:
    words: list[Word] = []
    reader = csv.reader(io.StringIO(tsv), delimiter="\t", quoting=csv.QUOTE_NONE)
    for row in reader:
        if len(row) < 12 or row[0] == "level" or row[0] != "5":
            continue
        text = row[11].strip()
        conf = float(row[10])
        if not text or conf < 0:
            continue
        x, y, w, h = (int(v) for v in row[6:10])
        words.append(
            Word(
                text=text,
                conf=round(min(conf, 100.0) / 100.0, 4),
                page=page,
                x0=round(max(0.0, x / width), 5),
                y0=round(max(0.0, y / height), 5),
                x1=round(min(1.0, (x + w) / width), 5),
                y1=round(min(1.0, (y + h) / height), 5),
            )
        )
    return words


def ocr_page(img: np.ndarray, page: int = 0, *, lang: str | None = None, psm: int = 3) -> PageWords:
    """Full-page OCR of a prepared (grayscale or BGR) image; ``lang`` defaults to the scanner
    adapter's OCR languages."""
    lang = lang or current_adapter().ocr_languages
    h, w = img.shape[:2]
    tsv = _run(["-l", lang, "--psm", str(psm), "--oem", "1", *_TSV], _png(img))
    return PageWords(number=page, words=parse_tsv(tsv, page, w, h), source="ocr")


def ocr_region(
    img: np.ndarray,
    bbox: tuple[float, float, float, float],
    hints: OcrHints,
    page: int = 0,
    *,
    lang: str | None = None,
) -> list[Word]:
    """Re-read one region (normalised bbox) with the template's PSM and character whitelist.
    Returned words carry page coordinates, not crop coordinates."""
    lang = lang or current_adapter().ocr_languages
    h, w = img.shape[:2]
    x0, y0, x1, y1 = bbox
    px0, py0, px1, py1 = int(x0 * w), int(y0 * h), int(np.ceil(x1 * w)), int(np.ceil(y1 * h))
    crop = img[py0:py1, px0:px1]
    if crop.size == 0:
        return []
    crop = cv2.copyMakeBorder(crop, 12, 12, 12, 12, cv2.BORDER_REPLICATE)
    args = ["-l", lang, "--psm", str(hints.psm), "--oem", "1"]
    if hints.whitelist:
        args += ["-c", f"tessedit_char_whitelist={hints.whitelist}"]
    tsv = _run([*args, *_TSV], _png(crop))
    ch, cw = crop.shape[:2]
    out: list[Word] = []
    for cw_word in parse_tsv(tsv, page, cw, ch):
        # crop coordinates (normalised to the padded crop) -> page coordinates
        gx0 = (cw_word.x0 * cw - 12 + px0) / w
        gx1 = (cw_word.x1 * cw - 12 + px0) / w
        gy0 = (cw_word.y0 * ch - 12 + py0) / h
        gy1 = (cw_word.y1 * ch - 12 + py0) / h
        out.append(
            Word(
                cw_word.text,
                cw_word.conf,
                page,
                min(max(gx0, 0.0), 1.0),
                min(max(gy0, 0.0), 1.0),
                min(max(gx1, 0.0), 1.0),
                min(max(gy1, 0.0), 1.0),
            )
        )
    return sorted(out, key=lambda x: x.x0)


def detect_rotation(img: np.ndarray) -> int:
    """Page orientation via Tesseract OSD: degrees to rotate clockwise to be upright (0/90/180/270).
    Returns 0 when OSD cannot decide."""
    try:
        out = _run(["--psm", "0", "-l", "osd"], _png(img))
    except OcrError:
        return 0
    m = re.search(r"Rotate:\s*(\d+)", out)
    conf = re.search(r"Orientation confidence:\s*([\d.]+)", out)
    if not m or not conf or float(conf.group(1)) < 2.0:
        return 0
    return int(m.group(1)) % 360
