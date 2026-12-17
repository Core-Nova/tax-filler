"""Bulgarian adapter of the document scanner (CY12): identifiers, text conventions and synthetic
samples. Loaded by the core through the entry point group ``taxfiller.scanner_adapters``."""

from .adapter import BulgarianScannerAdapter

__all__ = ["BulgarianScannerAdapter"]
