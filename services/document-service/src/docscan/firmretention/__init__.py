"""Retention of firm files per kind (AF11) and per entity (AF28): the rules are data
(``rules/<CC>/v<N>.yaml``) or the firm's own setting, the code only computes the day a file may be
destroyed. Knows no layer (import-linter)."""

from .entity import ENTITY, KIND, Effective, EntityRetention, effective
from .rules import EMPTY, RetentionRule, RetentionRules, load_rules

__all__ = [
    "EMPTY",
    "ENTITY",
    "KIND",
    "Effective",
    "EntityRetention",
    "RetentionRule",
    "RetentionRules",
    "effective",
    "load_rules",
]
