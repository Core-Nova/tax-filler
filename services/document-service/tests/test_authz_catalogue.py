"""The generated permission catalogue imports and agrees with the catalogue YAML in contracts/."""

from pathlib import Path

import yaml

from docscan.authz import catalogue

REPO = Path(__file__).resolve().parents[3]
CATALOGUE_YAML = REPO / "contracts" / "permissions" / "catalogue.yaml"


def _source() -> dict:
    return yaml.safe_load(CATALOGUE_YAML.read_text(encoding="utf-8"))


def test_lists_the_same_permissions_as_the_catalogue():
    assert list(catalogue.PERMISSIONS) == list(_source()["permissions"])


def test_lists_the_same_roles_and_deny_reasons():
    source = _source()
    roles = frozenset(source["roles"])
    assert roles == catalogue.ROLE_NAMES
    assert list(catalogue.DENY_REASONS) == list(source["denyReasons"])


def test_every_bundle_names_known_permissions():
    bundles = [*catalogue.ROLES.values(), *catalogue.RELATIONSHIPS.values()]
    named = {p for b in bundles for p in (*b.permissions, *b.conditional)}
    named |= {p for s in catalogue.SERVICE_SETS.values() for p in s.permissions}
    named |= set(catalogue.DELEGATE_SCOPES.values())
    assert named <= set(catalogue.PERMISSIONS)
