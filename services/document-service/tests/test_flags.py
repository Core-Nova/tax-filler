"""The flag client: shared evaluation vectors, registry defaults, snapshot handling."""

import json
from pathlib import Path

import pytest
import yaml

from docscan.flags import (
    CODE_DEFAULTS,
    FIRM_FILES,
    FlagRule,
    FlagStore,
    bucket,
    evaluate,
    parse_rule,
)

ROOT = Path(__file__).resolve().parents[3] / "flags"
VECTORS = json.loads((ROOT / "test-vectors.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", VECTORS["buckets"], ids=lambda c: f"{c['flagKey']}:{c['subject']}")
def test_buckets_match_the_shared_vectors(case):
    assert bucket(case["flagKey"], case["subject"]) == case["bucket"]


BOOLEAN_CASES = [c for c in VECTORS["evaluations"] if c["definition"]["type"] == "boolean"]


@pytest.mark.parametrize("case", BOOLEAN_CASES, ids=lambda c: c["name"])
def test_boolean_evaluations_match_the_shared_vectors(case):
    d, ctx = case["definition"], case["context"]
    got = evaluate(d["key"], d["default"], parse_rule(case["rule"]), ctx["subject"], ctx["roles"])
    assert got == case["expected"]


def test_code_defaults_are_the_registry_defaults():
    registry = yaml.safe_load((ROOT / "registry.yaml").read_text(encoding="utf-8"))["flags"]
    for key, default in CODE_DEFAULTS.items():
        assert registry[key]["default"] is default, key


def test_the_store_starts_at_the_defaults_and_takes_a_snapshot():
    store = FlagStore()
    assert store.enabled(FIRM_FILES, "firm-1") is False
    store.replace({"flags": [{"key": FIRM_FILES, "rule": {"allowList": ["firm-1"]}}]})
    assert store.enabled(FIRM_FILES, "firm-1") is True
    assert store.enabled(FIRM_FILES, "firm-2") is False
    store.replace({"flags": "not a list"})
    assert store.enabled(FIRM_FILES, "firm-1") is False
    store.set_rule(FIRM_FILES, FlagRule(everyone=True))
    assert store.enabled(FIRM_FILES, None) is True


def test_an_environment_turns_on_listed_flags_and_ignores_unknown_keys():
    store = FlagStore()
    assert store.enable([" firm.files ", "", "nope.such"]) == ["nope.such"]
    assert store.enabled(FIRM_FILES, "any-firm") is True
    assert store.enabled("nope.such", "any-firm") is False
    assert FlagStore().enable([]) == []


def test_the_environment_setting_defaults_to_nothing():
    from docscan.api.config import Settings

    assert Settings().flags_enabled_keys == []
    assert Settings(flags_enabled="firm.files, other").flags_enabled_keys == ["firm.files", "other"]
