"""A small, namespace-aware XML reader that cannot be made to expand or fetch anything (AF41).

Bank statements never need a DTD, so any document type declaration, entity declaration or external
entity is refused outright (``statement_forbidden_xml``): no billion laughs, no XXE, no external
subset. It is built on ``xml.parsers.expat`` directly (the standard library; no extra dependency)
with the declaration handlers raising, plus limits on depth and element count. Only UTF-8 is read.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import NoReturn
from xml.parsers import expat

from .model import StatementError

MAX_DEPTH = 24
MAX_ELEMENTS = 400_000
MAX_TEXT = 4000


@dataclass
class Node:
    """An element: local name, namespace URI, attributes, direct text and children."""

    name: str
    ns: str
    attrs: dict[str, str] = field(default_factory=dict)
    text: str = ""
    children: list[Node] = field(default_factory=list)

    def find(self, *path: str) -> Node | None:
        node: Node | None = self
        for step in path:
            node = next((c for c in node.children if c.name == step), None) if node else None
        return node

    def findall(self, name: str) -> list[Node]:
        return [c for c in self.children if c.name == name]

    def value(self, *path: str) -> str | None:
        node = self.find(*path)
        text = node.text.strip() if node else ""
        return text or None


def _refuse(*_args: object) -> NoReturn:
    raise StatementError("statement_forbidden_xml")


class _Builder:
    def __init__(self) -> None:
        self.root: Node | None = None
        self.stack: list[Node] = []
        self.count = 0

    def start(self, tag: str, attrs: dict[str, str]) -> None:
        self.count += 1
        if len(self.stack) >= MAX_DEPTH or self.count > MAX_ELEMENTS:
            raise StatementError("statement_malformed")
        ns, _, local = tag.rpartition(" ")
        local_attrs = {k.rpartition(" ")[2]: v for k, v in attrs.items()}
        node = Node(local, ns, local_attrs)
        if self.stack:
            self.stack[-1].children.append(node)
        elif self.root is None:
            self.root = node
        self.stack.append(node)

    def end(self, _tag: str) -> None:
        self.stack.pop()

    def data(self, text: str) -> None:
        if self.stack and len(self.stack[-1].text) < MAX_TEXT:
            self.stack[-1].text += text


def parse_xml(data: bytes) -> Node:
    """The root element of a UTF-8 XML document, or ``StatementError``."""
    if data.startswith((b"\xff\xfe", b"\xfe\xff", b"\x00")) or b"\x00" in data[:4]:
        raise StatementError("statement_encoding")
    if data.startswith(b"\xef\xbb\xbf"):
        data = data[3:]
    builder = _Builder()
    parser = expat.ParserCreate("utf-8", namespace_separator=" ")
    parser.buffer_text = True
    parser.StartElementHandler = builder.start
    parser.EndElementHandler = builder.end
    parser.CharacterDataHandler = builder.data
    # a statement has no use for any of these: refuse before anything is declared or resolved
    parser.StartDoctypeDeclHandler = _refuse
    parser.EntityDeclHandler = _refuse
    parser.ExternalEntityRefHandler = _refuse
    parser.SkippedEntityHandler = _refuse
    parser.NotationDeclHandler = _refuse
    parser.SetParamEntityParsing(expat.XML_PARAM_ENTITY_PARSING_NEVER)
    try:
        parser.Parse(data, True)
    except StatementError:
        raise
    except expat.ExpatError:
        raise StatementError("statement_malformed") from None
    if builder.root is None:
        raise StatementError("statement_malformed")
    return builder.root
