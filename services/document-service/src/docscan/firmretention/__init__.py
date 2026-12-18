"""Retention of firm files per kind (AF11): the rules are data (``rules/<CC>/v<N>.yaml``), the code
only computes the day a file may be destroyed. Knows no layer (import-linter)."""

from .rules import EMPTY, RetentionRule, RetentionRules, load_rules

__all__ = ["EMPTY", "RetentionRule", "RetentionRules", "load_rules"]
