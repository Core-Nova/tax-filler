"""Every operation of contracts/openapi/document.yaml, answered by the real app (real PostgreSQL,
S3 and NATS behind it), checked against its declared responses: status, media type and body schema,
problem details included. Complements ``tests/test_served_contract.py`` (which compares the shapes
the service declares with the file) by checking what it actually sends."""

from __future__ import annotations

import functools

import pytest

from docscan.flags import FIRM_FILES, FlagRule
from tests.contract.openapi_check import check_response, operations, path_for
from tests.service.test_firm_files import member_headers

PUBLIC = {"/health/live", "/health/ready", "/version", "/v1/imports/broker-csv/template"}
OPS = operations()
IDS = [f"{m} {p}" for m, p in OPS]


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


async def call(client, method: str, template: str, headers: dict | None = None, body=None):
    kwargs: dict = {"headers": headers or {}}
    if body is not None:
        kwargs["json"] = body
    return await client.request(method, path_for(template), **kwargs)


def test_the_contract_lists_the_operations_this_file_walks():
    assert len(OPS) >= 40
    assert {"POST /v1/documents", "GET /v1/documents", "GET /version"} <= {
        f"{m} {p}" for m, p in OPS
    }


@pytest.mark.parametrize(("method", "template"), OPS, ids=IDS)
async def test_the_answer_without_a_token_is_a_declared_response(client, method, template):
    r = await call(
        client, method, template, body={} if method in ("POST", "PUT", "PATCH") else None
    )
    if template in PUBLIC:
        assert r.status_code == 200
    else:
        assert r.status_code == 401
        assert r.json()["code"]
    assert check_response(method, template, r) == []


@pytest.mark.parametrize(("method", "template"), OPS, ids=IDS)
async def test_the_answer_of_a_firm_member_to_an_empty_request_is_a_declared_response(
    client, comps, member, method, template
):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    r = await call(
        client,
        method,
        template,
        member(role="partner"),
        {} if method in ("POST", "PUT", "PATCH") else None,
    )
    assert check_response(method, template, r) == []
