"""Small exception classes shared by several modules. Each builds its message itself, so a raise
site names the problem and carries no text (ruff TRY003). Each subclasses the type that was raised
before, so an ``except ValueError`` or ``except ConnectionError`` still catches it."""

from __future__ import annotations


class NotConnectedError(ConnectionError):
    """The message bus is not connected."""

    def __init__(self) -> None:
        super().__init__("nats not connected")


class UnknownColumnError(ValueError):
    """A column name that is not on the allow-list of the call site."""

    def __init__(self) -> None:
        super().__init__("unknown column")
