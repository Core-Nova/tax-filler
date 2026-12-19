"""The contract check itself: it must report a body, a status or a media type the contract does not
declare, or the tests that use it prove nothing. Needs no running service."""

from __future__ import annotations

import httpx

from tests.contract.openapi_check import check_response, operations

NEEDS: tuple[str, ...] = ()


def answer(status: int, body, media: str = "application/problem+json") -> httpx.Response:
    return httpx.Response(status, json=body, headers={"content-type": media})


def test_a_well_formed_problem_detail_passes():
    problem = {
        "type": "about:blank",
        "title": "Unauthorized",
        "status": 401,
        "code": "unauthorized",
    }
    assert check_response("GET", "/v1/documents", answer(401, problem)) == []


def test_a_problem_without_its_required_members_is_reported():
    found = check_response("GET", "/v1/documents", answer(401, {"title": "x"}))
    assert found
    assert "required" in found[0]


def test_an_undeclared_status_and_a_wrong_media_type_are_reported():
    assert "not declared" in check_response("GET", "/v1/documents", answer(418, {}))[0]
    wrong = check_response("GET", "/v1/documents", answer(401, {}, media="text/html"))
    assert "media type" in wrong[0]


def test_a_success_body_of_the_wrong_shape_is_reported():
    found = check_response(
        "GET", "/v1/documents", answer(200, {"documents": "no"}, "application/json")
    )
    assert found


def test_the_contract_has_every_family_the_flow_tests_cover():
    paths = {p.split("/")[2] for _, p in operations() if p.startswith("/v1/")}
    assert {
        "documents",
        "files",
        "client-exports",
        "entity-retention",
        "bookkeeping",
        "internal",
    } <= paths
