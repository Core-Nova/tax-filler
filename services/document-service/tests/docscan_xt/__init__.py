"""Scanner adapter of XT, a fictional country for tests only (CY21). It lives under ``tests/``, so
no image and no installed distribution carries it; the tests register it the way a real adapter
is registered, as an entry point of the group ``taxfiller.scanner_adapters``. It proves that a
country is scanned with an adapter and its pack's templates and no change to the core."""

from .adapter import XtScannerAdapter

__all__ = ["XtScannerAdapter"]
