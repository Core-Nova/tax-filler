"""Hostile and broken uploads for the fuzz tests (K24). Everything is synthetic and built from a
fixed seed; no personal data. ``corpus()`` returns ``(name, bytes)`` pairs in a stable order."""

from __future__ import annotations

import random
import struct
import zlib

from .conftest import FIXTURES

SEED = 20260524
MIB = 1024 * 1024


def _png_chunk(kind: bytes, body: bytes) -> bytes:
    crc = zlib.crc32(kind + body) & 0xFFFFFFFF
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", crc)


def bilevel_png(width: int, height: int, rows_written: int | None = None) -> bytes:
    """A 1-bit PNG whose header claims ``width`` x ``height``. Blank rows compress to almost
    nothing, so a few KB describe a huge picture (a pixel bomb). ``rows_written`` fewer rows
    than the height make a truncated body."""
    rows = height if rows_written is None else rows_written
    row = b"\x00" + b"\x00" * ((width + 7) // 8)
    comp = zlib.compressobj(9)
    parts = [comp.compress(row * 1000) for _ in range(rows // 1000)]
    parts.append(comp.compress(row * (rows % 1000)))
    parts.append(comp.flush())
    head = struct.pack(">IIBBBBB", width, height, 1, 0, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", head)
        + _png_chunk(b"IDAT", b"".join(parts))
        + _png_chunk(b"IEND", b"")
    )


def jpeg_with_size(jpeg: bytes, width: int, height: int) -> bytes:
    """The same JPEG with the frame header rewritten to another size."""
    at = jpeg.find(b"\xff\xc0")
    if at < 0:
        at = jpeg.find(b"\xff\xc2")
    out = bytearray(jpeg)
    out[at + 5 : at + 9] = struct.pack(">HH", height, width)
    return bytes(out)


def pdf_from_objects(objects: list[bytes], trailer_extra: bytes = b"") -> bytes:
    """A PDF with a correct xref table from raw object bodies (1-based numbers)."""
    out = bytearray(b"%PDF-1.7\n")
    offsets = []
    for i, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % i + body + b"\nendobj\n"
    xref_at = len(out)
    # test-quality: synthetic all-zero xref offset of the free entry, not an identifier
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    for off in offsets:
        out += b"%010d 00000 n \n" % off
    out += b"trailer\n<< /Size %d /Root 1 0 R %s >>\nstartxref\n%d\n%%%%EOF\n" % (
        len(objects) + 1,
        trailer_extra,
        xref_at,
    )
    return bytes(out)


def blank_pdf(pages: int, media: bytes = b"[0 0 595 842]", content: bytes | None = None) -> bytes:
    """``pages`` pages that share one content stream."""
    stream = content if content is not None else b"0 0 10 10 re f"
    kids = b" ".join(b"%d 0 R" % (4 + i) for i in range(pages))
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [%s] /Count %d /MediaBox %s >>" % (kids, pages, media),
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream),
    ]
    objs += [b"<< /Type /Page /Parent 2 0 R /Contents 3 0 R >>"] * pages
    return pdf_from_objects(objs)


def flate_bomb_pdf(raw_mib: int) -> bytes:
    """A one-page PDF whose content stream inflates to ``raw_mib`` MiB of zeros."""
    comp = zlib.compressobj(9)
    data = b"".join(comp.compress(b"\x00" * MIB) for _ in range(raw_mib)) + comp.flush()
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [4 0 R] /Count 1 /MediaBox [0 0 595 842] >>",
        b"<< /Length %d /Filter /FlateDecode >>\nstream\n%s\nendstream" % (len(data), data),
        b"<< /Type /Page /Parent 2 0 R /Contents 3 0 R >>",
    ]
    return pdf_from_objects(objs)


def odd_pdfs() -> list[tuple[str, bytes]]:
    base = blank_pdf(1)
    loop = pdf_from_objects(
        [
            b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Kids [2 0 R 3 0 R] /Count 2 /Parent 2 0 R >>",
            b"<< /Type /Pages /Kids [2 0 R] /Count 1 /Parent 2 0 R >>",
        ]
    )
    js = b"/OpenAction << /S /JavaScript /JS (app.alert(1)) >>"
    launch = b"/OpenAction << /S /Launch /F (cmd.exe) >>"
    encrypt = b"/Encrypt << /Filter /Standard /V 1 /R 2 >>"
    nested = b"[" * 20000 + b"]" * 20000
    return [
        ("pdf-header-only", b"%PDF-1.7\n"),
        ("pdf-no-objects", b"%PDF-1.7\n%%EOF\n"),
        ("pdf-no-xref", base.split(b"xref")[0]),
        ("pdf-bad-startxref", base.replace(b"startxref\n", b"startxref\n9999999")),
        ("pdf-zero-pages", blank_pdf(0)),
        ("pdf-page-tree-loop", loop),
        ("pdf-count-lies", base.replace(b"/Count 1", b"/Count 1000000000")),
        ("pdf-deep-nesting", pdf_from_objects([b"<< /Type /Catalog /Pages " + nested + b" >>"])),
        ("pdf-huge-length", base.replace(b"/Length 14", b"/Length 99999999999")),
        ("pdf-pages-31", blank_pdf(31)),
        ("pdf-pages-500", blank_pdf(500)),
        ("pdf-pages-5000", blank_pdf(5000)),
        ("pdf-media-14400", blank_pdf(1, media=b"[0 0 14400 14400]")),
        ("pdf-media-inverted", blank_pdf(1, media=b"[595 842 0 0]")),
        ("pdf-media-zero", blank_pdf(1, media=b"[0 0 0 0]")),
        ("pdf-media-huge-number", blank_pdf(1, media=b"[0 0 1e30 1e30]")),
        ("pdf-javascript", base.replace(b"/Type /Catalog", b"/Type /Catalog " + js)),
        ("pdf-launch", base.replace(b"/Type /Catalog", b"/Type /Catalog " + launch)),
        ("pdf-encrypted-stub", base.replace(b"/Root 1 0 R", b"/Root 1 0 R " + encrypt)),
        ("pdf-flate-bomb-64mib", flate_bomb_pdf(64)),
        ("pdf-garbage-tail", base + b"\x00" * 4096 + b"%PDF-1.7 trailing"),
    ]


def pixel_bombs(jpeg: bytes) -> list[tuple[str, bytes]]:
    return [
        ("png-bomb-16k-square", bilevel_png(16000, 16000)),
        ("png-bomb-header-only-60k", bilevel_png(60000, 60000, rows_written=10)),
        ("png-wide-1px", bilevel_png(2_000_000, 1)),
        ("png-zero-size", bilevel_png(0, 0, rows_written=0)),
        ("jpeg-claims-65535", jpeg_with_size(jpeg, 65535, 65535)),
        ("jpeg-claims-zero", jpeg_with_size(jpeg, 0, 0)),
    ]


def mutations(name: str, data: bytes, rng: random.Random) -> list[tuple[str, bytes]]:
    """Truncations, bit flips, zeroed and inserted runs of one valid file."""
    out = [(f"{name}-cut-{i}", data[: len(data) * i // 8]) for i in range(1, 8)]
    out.append((f"{name}-cut-last-byte", data[:-1]))
    for k in range(4):
        buf = bytearray(data)
        for _ in range(1 + k * 10):
            buf[rng.randrange(len(buf))] ^= 1 << rng.randrange(8)
        out.append((f"{name}-flip-{k}", bytes(buf)))
    for k in range(2):
        buf = bytearray(data)
        at = rng.randrange(len(buf))
        buf[at : at + 64] = b"\x00" * 64
        out.append((f"{name}-zero-run-{k}", bytes(buf)))
    at = rng.randrange(len(data))
    out.append(
        (
            f"{name}-insert-junk",
            data[:at] + bytes(rng.randrange(256) for _ in range(300)) + data[at:],
        )
    )
    return out


def container_tricks(pdf: bytes, png: bytes, jpeg: bytes) -> list[tuple[str, bytes]]:
    import io
    import zipfile

    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(zipfile.ZipInfo("bomb.bin", (2026, 1, 1, 0, 0, 0)), b"\x00" * (100 * MIB))
    zbomb = zbuf.getvalue()
    return [
        ("empty", b""),
        ("one-byte", b"%"),
        ("magic-pdf-only", b"%PDF-"),
        ("magic-png-only", b"\x89PNG\r\n\x1a\n"),
        ("magic-jpeg-only", b"\xff\xd8\xff"),
        # test-quality: synthetic the published IBAN example vector, text-file input for the scanner
        ("text-file", b"IBAN BG80BNBG96611020345678\n" * 50),
        ("html", b"<html><script>alert(1)</script></html>"),
        ("exe", b"MZ" + b"\x90" * 200),
        ("zip-bomb", zbomb),
        ("zip-bomb-with-pdf-magic", b"%PDF-1.7\n" + zbomb),
        ("pdf-magic-png-body", b"%PDF-" + png),
        ("png-magic-pdf-body", png[:8] + pdf),
        ("jpeg-magic-pdf-body", jpeg[:3] + pdf),
        ("pdf-then-png", pdf + png),
        ("png-then-pdf", png + pdf),
        ("jpeg-then-zip", jpeg + zbomb),
        ("pdf-then-zip", pdf + zbomb),
        ("pdf-in-leading-junk", b"JUNK" * 100 + pdf),
        ("null-bytes", b"\x00" * 100_000),
        ("random-100k", random.Random(SEED).randbytes(100_000)),
    ]


def corpus(sample_pdf: bytes, sample_png: bytes, sample_jpeg: bytes) -> list[tuple[str, bytes]]:
    rng = random.Random(SEED)
    cases: list[tuple[str, bytes]] = []
    cases += container_tricks(sample_pdf, sample_png, sample_jpeg)
    cases += odd_pdfs()
    cases += pixel_bombs(sample_jpeg)
    cases += mutations("pdf", sample_pdf, rng)
    cases += mutations("png", sample_png, rng)
    cases += mutations("jpeg", sample_jpeg, rng)
    return cases


def fixture_bytes(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()
