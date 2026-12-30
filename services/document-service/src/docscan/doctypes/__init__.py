"""Registry of document types of one country (TX05): what every type of the document catalogue is,
how long and where it is kept, what it feeds and what the product does with it. The registry is
data (``registry/<CC>/v<N>.yaml``), checked when it is loaded. Knows no layer (import-linter)."""

from .registry import (
    STATES,
    DocType,
    DocTypeRegistry,
    Feeds,
    RegistryError,
    Retention,
    load_registry,
    parse,
    types_with_consent,
)

__all__ = [
    "STATES",
    "DocType",
    "DocTypeRegistry",
    "Feeds",
    "RegistryError",
    "Retention",
    "load_registry",
    "parse",
    "types_with_consent",
]
