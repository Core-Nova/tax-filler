"""V48 (ADR 0007): the deletion of a whole firm and of one client group, against real PostgreSQL and
S3: every table has a rule and refuses rows of a deleted firm, everything of the scope goes with its
stored objects, the rest stays, nothing comes back, and evidence of an AML file outlives the firm."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import psycopg
import pytest
from psycopg import sql

from docscan.firm.config import build_scope_erasure
from docscan.firm.evidence import RETENTION_ENDED, Checked, Release
from docscan.firm.repository import FirmDatabase
from docscan.firm.scope_erasure_consumer import ScopeErasureConsumer
from docscan.firm.scope_erasure_repository import (
    BY_HAND,
    RULES,
    STAYS,
    WITH_THEIR_EXPORT,
    WITH_THEIR_FILE,
    refused,
)

from ..contract.test_event_contract import RecordingBus, problems
from .test_document_store import new_version
from .test_entity_retention import put_setting
from .test_evidence_hold import (  # noqa: F401  (fixtures)
    desk,
    evidence,
    member,
    objects,
    on,
    partner,
    service,
)
from .test_firm_files import CLIENT, FIRM, OTHER_FIRM, body, stored

STAYING_CLIENT = str(uuid.UUID(int=13))
# test-quality: allow-clock rows carry the real time; the deletion begins after the last upload link
NOW = datetime.now(UTC)
LATER = NOW + timedelta(hours=1)


class Desk:
    """The consumer with a recording bus, driven as the worker would."""

    def __init__(self, comps):
        self.comps = comps
        self.bus = RecordingBus()
        self.service = build_scope_erasure(comps.settings, comps.db, comps.storage, None)
        self.consumer = ScopeErasureConsumer(comps.settings, self.bus, self.service)

    async def say(self, name: str, **fields: object) -> SimpleNamespace:
        subject = self.consumer.subject(name)
        payload = {
            "eventId": str(uuid.uuid4()),
            "occurredAt": "2026-12-31T10:00:00Z",
            "firmId": FIRM,
            "requestId": str(uuid.uuid4()),
            "round": 3,
            **fields,
        }
        msg = Msg(subject, json.dumps(payload).encode())
        await self.consumer.handle(msg)
        return SimpleNamespace(request=payload["requestId"], msg=msg)

    def run(self, now: datetime = LATER) -> list[dict]:
        out = []
        while True:
            found, done = self.service.run_due(now)
            if not found:
                return out
            if done is not None:
                self.service.confirmed(done, now)
                out.append(done)

    def sent(self, name: str) -> list[dict]:
        return [p for s, p in self.bus.sent if s == self.consumer.subject(name)]


class Msg:
    def __init__(self, subject: str, data: bytes):
        self.subject, self.data, self.outcome = subject, data, ""
        self.metadata = SimpleNamespace(num_delivered=1)

    async def ack(self) -> None:
        self.outcome = "ack"

    async def term(self) -> None:
        self.outcome = "term"

    async def nak(self, delay: float) -> None:
        self.outcome = "nak"


@pytest.fixture
def deletion(on):  # noqa: F811
    return Desk(on)


def count(comps, table: str, firm: str = FIRM) -> int:
    query = sql.SQL("select count(*) as n from {} where firm_id = %s").format(sql.Identifier(table))
    with FirmDatabase(comps.db).bound(firm) as c:
        row = c.execute(query, (firm,)).fetchone()
    return row["n"]


def storage_away(prefix: str) -> int:
    raise ConnectionError


async def old_file(client, headers, data: bytes, **over) -> dict:
    """A file whose retention ended long ago."""
    return await stored(client, headers, data, **{"kind": "other", "year": 2001, **over})


def test_every_table_has_a_rule_and_every_firm_table_the_trigger(comps):
    with comps.db.pool.connection() as c:
        columns = c.execute(
            "select table_name, column_name from information_schema.columns c "
            "where table_schema = current_schema()"
        ).fetchall()
        guarded = c.execute(
            "select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid "
            "where t.tgname = 'refuse_erased_scope' "
            "and c.relnamespace = current_schema()::regnamespace"
        ).fetchall()
    tables = {r["table_name"] for r in columns}
    ruled = {*RULES, *BY_HAND, *WITH_THEIR_FILE, *WITH_THEIR_EXPORT, *STAYS}
    assert tables - ruled == set(), "say what the deletion of a firm does with it"
    assert ruled - tables == set()
    firm_tables = {r["table_name"] for r in columns if r["column_name"] == "firm_id"}
    assert firm_tables - {"scope_erasure"} == {r["relname"] for r in guarded}
    by_client = {r["table_name"] for r in columns if r["column_name"] == "client_id"}
    for table in by_client & set(RULES):
        assert RULES[table].of_client is not None, table


async def test_a_client_group_goes_with_its_objects_and_the_firm_stays(desk, deletion, partner):  # noqa: F811
    client, comps, headers, sample = desk[0], desk[1], desk[2](), desk[3]
    gone = await old_file(client, headers, sample.pdf)
    await new_version(client, headers, gone["id"], sample.pdf)
    stays = await old_file(client, headers, sample.pdf, clientId=STAYING_CLIENT)
    assert objects(comps, gone["id"])

    said = await deletion.say("client_deleted", clientId=CLIENT)
    assert said.msg.outcome == "ack"
    assert deletion.run(NOW) == []  # links to upload with are still out
    (done,) = deletion.run()
    assert (done["requestId"], done["clientId"], done["kept"]) == (said.request, CLIENT, [])
    assert done["deleted"]["firm_file"] == 1
    assert problems("identity.firm.erasure_completed.v1", done) == []

    assert not objects(comps, gone["id"])
    assert objects(comps, stays["id"])
    assert count(comps, "firm_file") == 1
    assert count(comps, "firm_file_version") == 0
    assert deletion.run() == []


async def test_nothing_of_a_deleted_client_group_is_written_again(desk, deletion):  # noqa: F811
    client, comps, headers, sample = desk[0], desk[1], desk[2](), desk[3]
    await deletion.say("client_deleted", clientId=CLIENT)
    created = await client.post(
        "/v1/files",
        json=body(size=10),
        headers={**headers, "Idempotency-Key": str(uuid.uuid4())},
    )
    assert created.status_code == 404, created.text
    assert count(comps, "firm_file") == 0
    await old_file(client, headers, sample.pdf, clientId=STAYING_CLIENT)
    with (
        pytest.raises(psycopg.Error) as late,
        FirmDatabase(comps.db).bound(FIRM) as c,
    ):
        c.execute(
            "insert into client_access (firm_id, client_id, restricted) values (%s, %s, false)",
            (FIRM, CLIENT),
        )
    assert refused(late.value)


async def test_a_firm_goes_whole_and_another_one_stays(desk, deletion):  # noqa: F811
    client, comps, member_of, sample = desk
    mine = await stored(client, member_of(), sample.pdf)  # its retention is still running
    other = await stored(client, member_of(firm=OTHER_FIRM), sample.pdf)
    await deletion.say("deleted")
    (done,) = deletion.run()
    assert done["clientId"] is None
    assert not objects(comps, mine["id"])
    left = {t: count(comps, t) for t in (*RULES, *BY_HAND, *WITH_THEIR_FILE, *WITH_THEIR_EXPORT)}
    assert {t: n for t, n in left.items() if n} == {}
    assert count(comps, "firm_file", OTHER_FIRM) == 1
    assert other["id"]


async def test_what_stands_against_it(desk, deletion, partner):  # noqa: F811
    client, comps, headers, sample = desk[0], desk[1], desk[2](), desk[3]
    f = await stored(client, headers, sample.pdf, kind="sales_invoices", year=2026)
    await evidence(client, headers, sample.pdf)
    await deletion.say("erasure_requested", clientId=CLIENT)
    (answer,) = deletion.sent("erasure_answered")
    assert (answer["round"], answer["service"]) == (3, "document-service")
    assert set(answer["reasons"]) == {"aml_retention_running", "retention_running"}
    assert problems("identity.firm.erasure_answered.v1", answer) == []

    await deletion.say("client_deleted", clientId=CLIENT)  # announced all the same: refused
    assert deletion.sent("erasure_answered")[-1]["reasons"] == answer["reasons"]
    assert deletion.run() == []
    assert objects(comps, f["id"])

    await deletion.say("erasure_requested", clientId=None)
    assert deletion.sent("erasure_answered")[-1]["reasons"] == []


async def test_evidence_outlives_the_firm_until_it_is_let_go(desk, deletion, service):  # noqa: F811
    client, comps, headers, sample = desk[0], desk[1], desk[2](), desk[3]
    kept = await evidence(client, headers, sample.pdf, kind="sales_invoices", year=2026)
    let_go = await evidence(client, headers, sample.pdf)
    await stored(client, headers, sample.pdf)
    await deletion.say("deleted")
    (done,) = deletion.run()
    assert done["kept"] == [{"reason": "aml_retention", "count": 2, "until": None}]
    assert count(comps, "firm_file") == 2
    assert count(comps, "client_access") == 0

    # no AML file references one of them: its hold ends, and the next day's look deletes it
    (question,) = service.questions(NOW + timedelta(hours=3))
    marks = {i["documentId"]: datetime.fromisoformat(i["markedAt"]) for i in question["items"]}
    answer = Checked(uuid.UUID(let_go["id"]), marks[let_go["id"]], referenced=False)
    assert service.answered(FIRM, (answer,)) == 1
    (fewer,) = deletion.run(LATER + timedelta(days=1, minutes=1))
    assert fewer["kept"][0]["count"] == 1
    assert not objects(comps, let_go["id"])

    # the other one's period ends: the accounting period of an invoice keeps nothing here any more
    release = Release(FIRM, (uuid.UUID(kept["id"]),), RETENTION_ENDED, NOW + timedelta(days=2))
    assert len(service.apply(release).gone) == 1
    (last,) = deletion.run(LATER + timedelta(days=2, minutes=2))
    assert last["kept"] == []
    assert count(comps, "firm_file") == 0
    assert deletion.run(LATER + timedelta(days=9)) == []


async def test_a_legal_hold_keeps_the_firm(desk, deletion, partner):  # noqa: F811
    client, comps, headers, sample = desk[0], desk[1], desk[2](), desk[3]
    entity = str(uuid.uuid4())
    await stored(client, headers, sample.pdf, entityId=entity)
    await put_setting(client, partner, entity, legalHold=True)
    await deletion.say("deleted")
    assert deletion.sent("erasure_answered")[-1]["reasons"] == ["legal_hold"]
    assert deletion.run() == []
    assert count(comps, "firm_file") == 1


async def test_it_can_be_announced_again_and_goes_on_after_a_failure(desk, deletion, monkeypatch):  # noqa: F811
    client, comps, headers, sample = desk[0], desk[1], desk[2](), desk[3]
    f = await old_file(client, headers, sample.pdf)
    request = str(uuid.uuid4())
    await deletion.say("client_deleted", clientId=CLIENT, requestId=request)
    await deletion.say("client_deleted", clientId=CLIENT, requestId=request)
    assert deletion.sent("erasure_completed") == []

    monkeypatch.setattr(comps.storage, "delete_prefix", storage_away)
    assert deletion.run() == []
    assert count(comps, "firm_file") == 1
    monkeypatch.undo()
    (done,) = deletion.run(LATER + timedelta(minutes=5))
    assert done["requestId"] == request
    assert not objects(comps, f["id"])

    await deletion.say("client_deleted", clientId=CLIENT, requestId=request)
    assert [p["deleted"] for p in deletion.sent("erasure_completed")] == [done["deleted"]]


async def test_a_message_that_cannot_be_read_deletes_nothing(deletion):
    for fields in ({"clientId": None}, {"clientId": "no id"}, {"firmId": None, "clientId": CLIENT}):
        said = await deletion.say("client_deleted", **fields)
        assert said.msg.outcome == "term"
    assert deletion.run() == []
