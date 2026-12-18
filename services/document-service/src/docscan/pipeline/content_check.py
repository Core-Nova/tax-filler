"""Content checks of an upload past its magic bytes (P08): files that are valid as two types
(polyglots) and PDFs with active content are refused, not cleaned. Pure functions on bytes, run by
``upload_check.inspect_upload`` at ``complete`` and again at the start of a scan.

* Polyglot: a ZIP (also JAR, APK, OOXML) whose central directory is found from the end of the file,
  markup a browser would sniff as HTML or SVG in the first KiB, or more than 1 KiB of data after a
  PDF's last ``%%EOF`` or a PNG's ``IEND``. A JPEG may carry data after its end (Motion Photos
  append a video), so only the ZIP and markup checks apply to it.
* Active PDF content: names of actions and objects that run or carry something (JavaScript,
  Launch, embedded files, RichMedia, XFA, remote go-to, form submission and import) anywhere in
  the object syntax or inside an object stream, hex escapes (``/J#61vaScript``) decoded. Page
  content and image streams are not searched: their bytes would match by chance.

Refusing rather than stripping keeps the stored original exactly what the person uploaded; the
message asks for the file printed or saved again as a plain PDF.
"""

from __future__ import annotations

import re

from docscan.pipeline.upload_errors import UploadRejected

TRAILING_LIMIT = 1024  # bytes of data allowed after a PDF's last %%EOF or a PNG's IEND
HEAD_WINDOW = 1024  # browsers sniff the first 512 bytes; twice that, to be safe
ACTIVE_NAMES = frozenset(
    {
        b"JavaScript",
        b"JS",
        b"Launch",
        b"EmbeddedFile",
        b"EmbeddedFiles",
        b"RichMedia",
        b"XFA",
        b"GoToE",
        b"GoToR",
        b"ImportData",
        b"SubmitForm",
    }
)
_MARKUP = (b"<html", b"<script", b"<svg", b"<!doctype html", b"<body", b"<iframe", b"<head>")
_NAME = re.compile(rb"/([^\x00\t\n\x0c\r ()<>\[\]{}/%]+)")
_HEX = re.compile(rb"#([0-9A-Fa-f]{2})")
_STREAM = re.compile(rb"stream\r?\n")
_ENDSTREAM = b"endstream"
_ZIP_EOCD = b"PK\x05\x06"
_ZIP_CENTRAL = b"PK\x01\x02"
_ZIP_WINDOW = 65_535 + 22  # the end record plus the longest comment
_BLANK = b" \t\r\n\x00\x0c"

POLYGLOT = (
    "polyglot_file",
    "The file is also another kind of file; save it again as PDF or picture",
)
ACTIVE = (
    "active_content",
    "The PDF contains scripts, actions or attachments; print it to PDF again",
)


def pdf_names(raw: bytes) -> set[bytes]:
    """Every PDF name in ``raw``, hex escapes decoded."""
    return {
        _HEX.sub(lambda m: bytes([int(m.group(1), 16)]), m.group(1)) for m in _NAME.finditer(raw)
    }


def refuse_active_names(raw: bytes) -> None:
    if pdf_names(raw) & ACTIVE_NAMES:
        raise UploadRejected(*ACTIVE)


def check_pdf_syntax(data: bytes) -> None:
    """Active names in the object syntax, outside stream bodies (each skipped to its
    ``endstream``)."""
    pos = 0
    for match in _STREAM.finditer(data):
        if match.start() < pos:
            continue
        refuse_active_names(data[pos : match.start()])
        end = data.find(_ENDSTREAM, match.end())
        pos = len(data) if end < 0 else end + len(_ENDSTREAM)
    refuse_active_names(data[pos:])


def is_object_stream(data: bytes, stream_start: int) -> bool:
    """Whether the dictionary in front of the ``stream`` keyword at ``stream_start`` says
    ``/Type /ObjStm`` (an object stream holds compressed dictionaries)."""
    head = data[max(0, stream_start - 2048) : stream_start]
    cut = head.rfind(b"obj")
    return b"ObjStm" in pdf_names(head[cut:] if cut >= 0 else head)


def check_polyglot(data: bytes, kind: str) -> None:
    """Raises UploadRejected(``polyglot_file``) when ``data`` also reads as another type."""
    if _has_zip_directory(data) or _has_markup_head(data):
        raise UploadRejected(*POLYGLOT)
    if kind == "pdf":
        _check_tail(data, data.rfind(b"%%EOF"), 5)
    elif kind == "png":
        _check_tail(data, _png_end(data), 0)


def _check_tail(data: bytes, at: int, marker: int) -> None:
    if at < 0:
        return  # no end marker: the parser decides whether it is readable
    if len(data[at + marker :].strip(_BLANK)) > TRAILING_LIMIT:
        raise UploadRejected(*POLYGLOT)


def _has_markup_head(data: bytes) -> bool:
    head = data[:HEAD_WINDOW].lower()
    return any(marker in head for marker in _MARKUP)


def _has_zip_directory(data: bytes) -> bool:
    """A ZIP end record near the end whose central directory is where a ZIP reader looks for it
    (by the recorded offset, or right in front of the end record)."""
    floor = max(0, len(data) - _ZIP_WINDOW)
    at = data.rfind(_ZIP_EOCD, floor)
    while at >= 0:
        if at + 22 <= len(data) and _central_directory_at(data, at):
            return True
        at = data.rfind(_ZIP_EOCD, floor, at)
    return False


def _central_directory_at(data: bytes, eocd: int) -> bool:
    size = int.from_bytes(data[eocd + 12 : eocd + 16], "little")
    offset = int.from_bytes(data[eocd + 16 : eocd + 20], "little")
    starts = (offset, eocd - size)
    return any(0 <= s < eocd and data[s : s + 4] == _ZIP_CENTRAL for s in starts)


def _png_end(data: bytes) -> int:
    """Offset just past the ``IEND`` chunk, or -1 when the chunks cannot be followed."""
    pos = 8
    while pos + 12 <= len(data):
        length = int.from_bytes(data[pos : pos + 4], "big")
        kind = data[pos + 4 : pos + 8]
        pos += 12 + length
        if kind == b"IEND":
            return pos
    return -1
