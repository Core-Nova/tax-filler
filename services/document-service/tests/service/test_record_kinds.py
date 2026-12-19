"""AF52 against real PostgreSQL and NATS: ``GET /v1/record-kinds`` for any member of the active
firm (decided on ``sub`` and recorded), never for a portal contact or a token without a firm."""

from __future__ import annotations

import json

from docscan.firm.model import record_kinds

from .conftest import auth
from .test_firm_files import FIRM, READER, member_headers

CONTACT = "00000000-0000-0000-0000-000000000068"


async def test_any_member_reads_the_file_lifecycle_whatever_the_flags(client, token):
    r = await client.get("/v1/record-kinds", headers=member_headers(token, READER, "read-only"))
    assert r.status_code == 200, r.text
    assert r.headers["Cache-Control"] == "private, no-store"
    assert r.json() == {"kinds": record_kinds()}
    [kind] = r.json()["kinds"]
    assert (kind["type"], kind["initialStatus"]) == ("file", "uploading")


async def test_the_decision_is_recorded_with_the_firm(client, comps, token):
    r = await client.get("/v1/record-kinds", headers=member_headers(token))
    assert r.status_code == 200
    stream = comps.settings.audit_stream
    info = await comps.bus.js.stream_info(stream)
    last = json.loads((await comps.bus.js.get_msg(stream, info.state.last_seq)).data)
    assert (last["permission"], last["result"], last["firmId"]) == ("firm.read", "allow", FIRM)
    assert last["resourceType"] == "firm"


async def test_a_contact_a_solo_workspace_and_no_token_are_refused(client, token):
    contact = auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))
    refused = await client.get("/v1/record-kinds", headers=contact)
    assert (refused.status_code, refused.json()["code"]) == (403, "permission_missing")
    solo = auth(token(READER, ws=FIRM, scope=None))
    assert (await client.get("/v1/record-kinds", headers=solo)).status_code == 403
    assert (await client.get("/v1/record-kinds")).status_code == 401
