"""A tiny safe evaluator for template check expressions.

Grammar (decimal arithmetic only; no names other than template field keys, no calls, no
attributes, no eval):

    check  := sum (("==" | "!=" | "<=" | ">=" | "<" | ">") sum)
    sum    := term (("+" | "-") term)*
    term   := unary (("*" | "/") unary)*
    unary  := "-" unary | atom
    atom   := NUMBER | NAME | "(" sum ")"
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from decimal import Decimal, DivisionByZero, InvalidOperation

_TOKEN = re.compile(
    r"\s*(?:(?P<num>\d+(?:\.\d+)?)|(?P<name>[A-Za-z_][A-Za-z0-9_]*)"
    r"|(?P<op>==|!=|<=|>=|<|>|[-+*/()]))"
)
_CMP_OPS = ("==", "!=", "<=", ">=", "<", ">")


class ExprError(ValueError):
    pass


@dataclass(frozen=True)
class Expr:
    source: str
    op: str
    left: tuple
    right: tuple

    @property
    def names(self) -> tuple[str, ...]:
        found: list[str] = []
        _collect(self.left, found)
        _collect(self.right, found)
        return tuple(dict.fromkeys(found))

    def sides(self, values: Mapping[str, Decimal]) -> tuple[Decimal, Decimal]:
        try:
            return _eval(self.left, values), _eval(self.right, values)
        except (DivisionByZero, InvalidOperation) as exc:
            raise ExprError(f"arithmetic error in {self.source!r}") from exc

    def evaluate(self, values: Mapping[str, Decimal], tolerance: Decimal = Decimal(0)) -> bool:
        """Compare both sides. Tolerance is slack: ==/!= use |a-b| <= tol; orderings allow a
        difference of tol in the permissive direction."""
        a, b = self.sides(values)
        return compare(self.op, a, b, tolerance)


def compare(op: str, a: Decimal, b: Decimal, tol: Decimal) -> bool:
    if op == "==":
        return abs(a - b) <= tol
    if op == "!=":
        return abs(a - b) > tol
    if op == "<=":
        return a <= b + tol
    if op == "<":
        return a < b + tol
    if op == ">=":
        return a + tol >= b
    return a + tol > b


def parse_expr(source: str) -> Expr:
    parser = _Parser(_tokenise(source), source)
    left = parser.sum()
    op = parser.take()
    if op not in _CMP_OPS:
        raise ExprError(f"{source!r}: expected a comparison (==, <=, ...), got {op or 'end'!r}")
    right = parser.sum()
    if parser.peek() is not None:
        raise ExprError(f"{source!r}: unexpected {parser.peek()!r} (one comparison only)")
    return Expr(source, op, left, right)


def _tokenise(source: str) -> list[tuple[str, str]]:
    if not isinstance(source, str) or not source.strip():
        raise ExprError("empty expression")
    pos, out = 0, []
    while pos < len(source):
        if not source[pos:].strip():
            break
        m = _TOKEN.match(source, pos)
        if not m:
            raise ExprError(f"{source!r}: unexpected character {source[pos:].lstrip()[0]!r}")
        kind = m.lastgroup or ""
        out.append((kind, m.group(kind)))
        pos = m.end()
    return out


class _Parser:
    def __init__(self, tokens: list[tuple[str, str]], source: str):
        self.t, self.i, self.source = tokens, 0, source

    def peek(self) -> str | None:
        return self.t[self.i][1] if self.i < len(self.t) else None

    def take(self) -> str | None:
        v = self.peek()
        self.i += 1
        return v

    def sum(self) -> tuple:
        node = self.term()
        while self.peek() in ("+", "-"):
            node = (self.take(), node, self.term())
        return node

    def term(self) -> tuple:
        node = self.unary()
        while self.peek() in ("*", "/"):
            node = (self.take(), node, self.unary())
        return node

    def unary(self) -> tuple:
        if self.peek() == "-":
            self.take()
            return ("neg", self.unary())
        return self.atom()

    def atom(self) -> tuple:
        if self.i >= len(self.t):
            raise ExprError(f"{self.source!r}: unexpected end")
        kind, text = self.t[self.i]
        if kind == "num":
            self.i += 1
            return ("num", Decimal(text))
        if kind == "name":
            self.i += 1
            return ("name", text)
        if text == "(":
            self.i += 1
            node = self.sum()
            if self.take() != ")":
                raise ExprError(f"{self.source!r}: missing ')'")
            return node
        raise ExprError(f"{self.source!r}: unexpected {text!r}")


def _collect(node: tuple, out: list[str]) -> None:
    if node[0] == "name":
        out.append(node[1])
    elif node[0] != "num":
        for child in node[1:]:
            _collect(child, out)


def _eval(node: tuple, values: Mapping[str, Decimal]) -> Decimal:
    kind = node[0]
    if kind == "num":
        return node[1]
    if kind == "name":
        if node[1] not in values:
            raise ExprError(f"no value for {node[1]!r}")
        return values[node[1]]
    if kind == "neg":
        return -_eval(node[1], values)
    a, b = _eval(node[1], values), _eval(node[2], values)
    if kind == "+":
        return a + b
    if kind == "-":
        return a - b
    if kind == "*":
        return a * b
    return a / b
