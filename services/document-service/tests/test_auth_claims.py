"""Access-token claim parsing: roles are checked against the generated catalogue."""

from docscan.models.principal import to_principal


def test_roles_keep_only_catalogue_names():
    principal = to_principal({"sub": "u-1", "roles": ["TAX_USER", "ROOT", "admin", 7, "ANALYST"]})
    assert principal.roles == frozenset({"TAX_USER", "ANALYST"})


def test_missing_or_malformed_claims_give_empty_sets():
    principal = to_principal({"sub": "u-1", "roles": None, "scope": 3, "tax_years": "2025"})
    assert principal.roles == frozenset()
    assert principal.scopes == frozenset()
    assert principal.tax_years == frozenset()


def test_scopes_actor_and_years():
    principal = to_principal(
        {
            "sub": "u-1",
            "act": {"sub": "a-1"},
            "scope": "documents:read documents:write",
            "tax_years": [2025, True, "2026"],
        }
    )
    assert principal.actor == "a-1"
    assert principal.scopes == frozenset({"documents:read", "documents:write"})
    assert principal.tax_years == frozenset({2025})


def test_firm_claims_and_the_decision_subject():
    principal = to_principal(
        {"sub": "m-1", "ws": "firm-1", "ws_roles": ["accountant", 3], "amr": ["pwd", "otp"]}
    )
    assert principal.ws == "firm-1"
    assert principal.ws_roles == frozenset({"accountant"})
    person = principal.person()
    assert (person.ws, person.ws_roles, person.amr) == (
        "firm-1",
        frozenset({"accountant"}),
        frozenset({"pwd", "otp"}),
    )


def test_firm_roles_count_only_with_an_active_firm():
    principal = to_principal({"sub": "m-1", "ws": " ", "ws_roles": ["partner"]})
    assert principal.ws is None
    assert principal.ws_roles == frozenset()


def test_a_ws_is_a_firm_only_with_ws_roles():
    firm = to_principal({"sub": "m-1", "ws": "firm-1", "ws_roles": ["partner"]})
    solo = to_principal({"sub": "m-1", "ws": "ws-1"})
    none = to_principal({"sub": "m-1"})
    assert firm.firm == "firm-1"
    assert solo.ws == "ws-1"
    assert solo.firm is None
    assert none.firm is None
