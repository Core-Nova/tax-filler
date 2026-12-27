"""Synthetic test documents: obviously fake people and companies, valid-checksum identifiers.

    python -m docscan_bg.samples --out <dir> [--count N] [--seed S]

Every document is drawn once as a born-digital PDF (reportlab, real text layer) and rendered to
an image with pypdfium2; the image is then degraded (rotation, blur, shadow, JPEG noise,
perspective). Each document comes with its expected fields as JSON, plus a ``manifest.json``.
Mirrors the idea of libs/validation Synthetic: seeded, never real identifiers.

    python -m docscan_bg.samples --out <dir> --full [--seed S]

writes the full golden set (Q11): every layout at least 30 pages, with print styles (amount,
currency and date formats) and the extra capture conditions of ``CAPTURES`` (``generate_full_set``).

``core`` holds what all documents share, one module per group holds the values and the drawing of
its document types (``BUILDERS``), ``capture`` the degradations and ``sets`` the golden sets.
"""

from .capture import (
    CAPTURES,
    UnknownVariantError,
    apply_capture,
    blur,
    encode,
    make_variant,
    noisy,
    perspective,
    rescale,
    rotate_photo,
    rotate_scan,
    shadow,
    with_margin,
)
from .core import (
    CURRENCIES,
    DATE_FORMATS,
    MONEY_FORMATS,
    PAGE_H_MM,
    PAGE_W_MM,
    CheckDigitError,
    FontNotFoundError,
    PrintStyle,
    SampleDoc,
    Sheet,
    date_text,
    find_fonts,
    fmt_money,
    make_company,
    make_egn,
    make_eik,
    make_iban,
    make_lnch,
    make_person,
    print_style,
    render_image,
    render_pdf,
)
from .nra_statement import NRA_MAX_ROWS, make_nra_statement
from .personal import (
    draw_sb_45_1_label_value,
    draw_sb_45_1_stacked_table,
    reconciliation,
    sb_45_1_values,
)
from .sets import (
    ALL_CAPTURES,
    CURRENCY_LAYOUTS,
    FULL_SEED,
    LAYOUTS,
    VARIANTS,
    full_set_plan,
    generate_full_set,
    generate_set,
    main,
    make_document,
)
from .unknown import make_unknown

__all__ = [
    "ALL_CAPTURES",
    "CAPTURES",
    "CURRENCIES",
    "CURRENCY_LAYOUTS",
    "DATE_FORMATS",
    "FULL_SEED",
    "LAYOUTS",
    "MONEY_FORMATS",
    "NRA_MAX_ROWS",
    "PAGE_H_MM",
    "PAGE_W_MM",
    "VARIANTS",
    "CheckDigitError",
    "FontNotFoundError",
    "PrintStyle",
    "SampleDoc",
    "Sheet",
    "UnknownVariantError",
    "apply_capture",
    "blur",
    "date_text",
    "draw_sb_45_1_label_value",
    "draw_sb_45_1_stacked_table",
    "encode",
    "find_fonts",
    "fmt_money",
    "full_set_plan",
    "generate_full_set",
    "generate_set",
    "main",
    "make_company",
    "make_document",
    "make_egn",
    "make_eik",
    "make_iban",
    "make_lnch",
    "make_nra_statement",
    "make_person",
    "make_unknown",
    "make_variant",
    "noisy",
    "perspective",
    "print_style",
    "reconciliation",
    "render_image",
    "render_pdf",
    "rescale",
    "rotate_photo",
    "rotate_scan",
    "sb_45_1_values",
    "shadow",
    "with_margin",
]
