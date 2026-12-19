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
from typing import Self

_TOKEN = re.compile(
    r"\s*(?:(?P<num>\d+(?:\.\d+)?)|(?P<name>[A-Za-z_][A-Za-z0-9_]*)"
    r"|(?P<op>==|!=|<=|>=|<|>|[-+*/()]))"
)
_CMP_OPS = ("==", "!=", "<=", ">=", "<", ">")

# A syntax-tree node: ("num", Decimal), ("name", str), ("neg", Node) or (operator, Node, Node).
type Node = tuple[str, Decimal | str | Node] | tuple[str, Node, Node]


class ExprError(ValueError):
    @classmethod
    def arithmetic(cls, source: object) -> Self:
        return cls(f"arithmetic error in {source!r}")

    @classmethod
    def expected_comparison(cls, source: object, op: object) -> Self:
        return cls(f"{source!r}: expected a comparison (==, <=, ...), got {op or 'end'!r}")

    @classmethod
    def one_comparison_only(cls, source: object, extra: object) -> Self:
        return cls(f"{source!r}: unexpected {extra!r} (one comparison only)")

    @classmethod
    def empty(cls) -> Self:
        return cls("empty expression")

    @classmethod
    def unexpected_character(cls, source: str, pos: int) -> Self:
        return cls(f"{source!r}: unexpected character {source[pos:].lstrip()[0]!r}")

    @classmethod
    def unexpected_end(cls, source: object) -> Self:
        return cls(f"{source!r}: unexpected end")

    @classmethod
    def missing_paren(cls, source: object) -> Self:
        return cls(f"{source!r}: missing ')'")

    @classmethod
    def unexpected(cls, source: object, text: object) -> Self:
        return cls(f"{source!r}: unexpected {text!r}")

    @classmethod
    def no_value(cls, arg: object) -> Self:
        return cls(f"no value for {arg!r}")


@dataclass(frozen=True)
class Expr:
    source: str
    op: str
    left: Node
    right: Node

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
            raise ExprError.arithmetic(self.source) from exc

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
        raise ExprError.expected_comparison(source, op)
    right = parser.sum()
    if parser.peek() is not None:
        raise ExprError.one_comparison_only(source, parser.peek())
    return Expr(source, op, left, right)


def _tokenise(source: str) -> list[tuple[str, str]]:
    if not isinstance(source, str) or not source.strip():
        raise ExprError.empty()
    pos, out = 0, []
    while pos < len(source):
        if not source[pos:].strip():
            break
        m = _TOKEN.match(source, pos)
        if not m:
            raise ExprError.unexpected_character(source, pos)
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

    def sum(self) -> Node:
        node = self.term()
        while (op := self.peek()) in ("+", "-"):
            self.take()
            node = (op, node, self.term())
        return node

    def term(self) -> Node:
        node = self.unary()
        while (op := self.peek()) in ("*", "/"):
            self.take()
            node = (op, node, self.unary())
        return node

    def unary(self) -> Node:
        if self.peek() == "-":
            self.take()
            return ("neg", self.unary())
        return self.atom()

    def atom(self) -> Node:
        if self.i >= len(self.t):
            raise ExprError.unexpected_end(self.source)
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
                raise ExprError.missing_paren(self.source)
            return node
        raise ExprError.unexpected(self.source, text)


def _collect(node: Node, out: list[str]) -> None:
    """The names in the tree, left to right (a number adds nothing)."""
    if len(node) == 3:
        _collect(node[1], out)
        _collect(node[2], out)
        return
    arg = node[1]
    if isinstance(arg, str):  # ("name", key)
        out.append(arg)
    elif isinstance(arg, tuple):  # ("neg", operand)
        _collect(arg, out)


def _eval(node: Node, values: Mapping[str, Decimal]) -> Decimal:
    if len(node) == 2:
        return _eval_leaf(node[1], values)
    kind = node[0]
    a, b = _eval(node[1], values), _eval(node[2], values)
    if kind == "+":
        return a + b
    if kind == "-":
        return a - b
    if kind == "*":
        return a * b
    return a / b


def _eval_leaf(arg: Decimal | str | Node, values: Mapping[str, Decimal]) -> Decimal:
    """``num`` carries its Decimal, ``name`` its key and ``neg`` its operand."""
    if isinstance(arg, Decimal):
        return arg
    if isinstance(arg, str):
        if arg not in values:
            raise ExprError.no_value(arg)
        return values[arg]
    return -_eval(arg, values)
