"""L1-12: a firm file attached to an anti-money-laundering file is on hold until compliance-service
lets go of it, against real PostgreSQL, S3 and NATS. The bin purge and the entity's deletion run leave
it; the release deletes exactly the named files with their objects; twice, too early, a failed
object deletion, a new mark and another rule are all handled; nothing says what the hold is for."""

from __future__ import annotations

import functools
import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
import pytest_asyncio

from docscan.events.worker import Worker
from docscan.firm import evidence_consumer
from docscan.firm.config import build_evidence_service
from docscan.firm.evidence import DETACHED, RETENTION_ENDED, Release, removed_from_search
from docscan.firm.evidence_consumer import EvidenceReleasedConsumer
from docscan.firm.repository import FirmDatabase
from docscan.flags import FIRM_BIN_PURGE, FIRM_DATA_PROTECTION, FIRM_FILES, FlagRule

from ..contract.test_event_contract import RecordingBus, problems
from .test_confidential_files import mark
from .test_document_store import age_bin, bin_it, new_version, pdf_bytes, purge_of
from .test_entity_retention import put_setting, run
from .test_firm_files import (
    CLIENT,
    FIRM,
    OTHER_FIRM,
    PARTNER,
    if_match,
    member_headers,
    stored,
)

# test-quality: allow-clock marks carry the real time; a release is decided long after them
LATER = datetime.now(UTC) + timedelta(days=1)
TELLING = ("aml", "evidence", "launder", "compliance")


@pytest.fixture
def on(comps):
    for flag in (FIRM_FILES, FIRM_DATA_PROTECTION, FIRM_BIN_PURGE):
        comps.flags.set_rule(flag, FlagRule(everyone=True))
    return comps


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def desk(client, on, member, sample):
    """What most tests need, as one argument: the API, the components, a member, a PDF."""
    return client, on, member, sample


@pytest.fixture
def partner(member):
    return member(PARTNER, "partner")


@pytest.fixture
def service(on):
    return build_evidence_service(on.settings, on.db, on.storage, on.bus)


@pytest_asyncio.fixture
async def consumer(on, service, monkeypatch) -> EvidenceReleasedConsumer:
    monkeypatch.setattr(evidence_consumer, "FIRST_RETRY", 0.05)
    monkeypatch.setattr(evidence_consumer, "LAST_RETRY", 0.05)
    c = EvidenceReleasedConsumer(on.settings, on.bus, service)
    await c.setup()
    return c


async def evidence(client, headers, data: bytes, **over) -> dict:
    """A stored file attached to an AML file."""
    f = await stored(client, headers, data, **{"kind": "other", "year": 2001, **over})
    r = await mark(client, headers, f["id"], "aml_evidence")
    assert r.status_code == 200, r.text
    return r.json()


def event(*ids: str, reason: str = RETENTION_ENDED, firm: str = FIRM, at: datetime = LATER) -> dict:
    return {
        "eventId": str(uuid.uuid4()),
        "occurredAt": at.isoformat().replace("+00:00", "Z"),
        "firmId": firm,
        "amlFileId": str(uuid.uuid4()),
        "documentIds": list(ids),
        "reason": reason,
    }


def release(*ids: str, reason: str = RETENTION_ENDED, at: datetime = LATER) -> Release:
    return Release(FIRM, tuple(uuid.UUID(i) for i in ids), reason, at)


async def announce(comps, body: dict | bytes) -> None:
    data = body if isinstance(body, bytes) else json.dumps(body).encode()
    await comps.bus.js.publish(comps.settings.evidence_released_subject, data)


async def drain(consumer: EvidenceReleasedConsumer, want: int) -> int:
    done = 0
    for _ in range(20):
        done += await consumer.poll(timeout=0.5)
        if done >= want:
            break
    return done


async def status_of(client, headers, file_id: str) -> int:
    return (await client.get(f"/v1/files/{file_id}", headers=headers)).status_code


class FailsOnce:
    """An object store that is down for the first call."""

    def __init__(self, real):
        self.real, self.calls = real, 0

    def __call__(self, prefix: str) -> int:
        self.calls += 1
        if self.calls == 1:
            raise OSError
        return self.real(prefix)


def objects(comps, file_id: str) -> list[str]:
    return comps.storage.keys(comps.storage.firm_file_prefix(FIRM, file_id))


def rows_left(comps, file_id: str) -> int:
    with FirmDatabase(comps.db).bound(FIRM) as c:
        return sum(
            c.execute(query, (file_id,)).fetchone()["n"]
            for query in (
                "select count(*) n from firm_file where id = %s",
                "select count(*) n from firm_file_version where file_id = %s",
                "select count(*) n from record_activity where record_id = %s",
            )
        )


# ---------------------------------------------------------------- the hold
async def test_the_bin_purge_archives_a_held_file_and_says_only_that_it_is_held(
    client, on, member, sample
):
    held = await evidence(client, member(), pdf_bytes(sample, b"a"))
    loose = await stored(client, member(), pdf_bytes(sample, b"b"), kind="other", year=2001)
    for f in (held, loose):
        await bin_it(client, member(), f)
        age_bin(on, f["id"], 45)
    result, events = purge_of(on).sweep()
    assert (result.deleted, result.archived) == (1, 1)
    assert await status_of(client, member(), loose["id"]) == 404
    kept = (await client.get(f"/v1/files/{held['id']}", headers=member())).json()
    assert kept["data"]["docStatus"] == "archived"
    assert kept["data"]["retention"] == {
        "keepUntil": None, "held": True, "rule": "hold", "verify": False,
    }  # fmt: skip
    history = await client.get(f"/v1/files/{held['id']}/history", headers=member())
    said = (json.dumps(events) + history.text).lower()
    assert "retention_hold" in said
    assert not [word for word in TELLING if word in said]


async def test_an_entity_run_skips_a_held_file_and_counts_it_as_kept(
    client, on, member, partner, sample
):
    held = await evidence(client, member(), pdf_bytes(sample, b"a"))
    only = await run(client, partner, dry=False)
    assert only.status_code == 409
    assert only.json()["code"] == "nothing_due"
    due = await stored(client, member(), pdf_bytes(sample, b"b"), kind="other", year=2001)
    plan = await run(client, partner, dry=True)
    assert plan.json()["kept"] == {"files": 1, "held": 1, "until": None}
    assert [i["id"] for i in plan.json()["items"]] == [due["id"]]
    done = await run(client, partner, dry=False)
    assert (done.json()["files"], done.json()["kept"]) == (1, 1)
    assert await status_of(client, member(), held["id"]) == 200
    assert objects(on, held["id"])
    said = (only.text + plan.text + done.text).lower()
    assert not [word for word in TELLING if word in said]


async def test_a_file_put_on_hold_after_the_plan_was_made_stays(desk, partner, monkeypatch):
    client, on, member, sample = desk
    f = await stored(client, member(), sample.pdf, kind="other", year=2001)
    service = on.files.entity_retention
    plan = service._plan(FIRM, CLIENT, f["data"]["entityId"], LATER.date())
    assert len(plan.due) == 1
    await mark(client, member(), f["id"], "aml_evidence")
    monkeypatch.setattr(service, "_plan", lambda *_: plan)
    done = (await run(client, partner, dry=False)).json()
    assert (done["files"], done["kept"], done["failed"]) == (0, 1, 0)
    assert objects(on, f["id"])


async def test_a_firm_mark_alone_holds_nothing(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, kind="other", year=2001)
    await mark(client, member(), f["id"])
    await bin_it(client, member(), f)
    age_bin(on, f["id"], 45)
    assert purge_of(on).sweep()[0].deleted == 1


# ---------------------------------------------------------------- the release
async def test_the_release_deletes_exactly_the_named_files_with_every_object(
    client, on, member, sample, consumer
):
    gone = await evidence(client, member(), pdf_bytes(sample, b"a"))
    await new_version(client, member(), gone["id"], pdf_bytes(sample, b"b"))
    kept = await evidence(client, member(), pdf_bytes(sample, b"c"))
    assert len(objects(on, gone["id"])) == 2
    await announce(on, event(gone["id"]))
    assert await drain(consumer, 1) == 1
    assert objects(on, gone["id"]) == []
    assert rows_left(on, gone["id"]) == 0
    assert await status_of(client, member(), gone["id"]) == 404
    assert await status_of(client, member(), kept["id"]) == 200
    assert objects(on, kept["id"])
    # the same event again, and one about a file this service never had
    await announce(on, event(gone["id"]))
    await announce(on, event(str(uuid.uuid4())))
    assert await drain(consumer, 2) == 2
    assert await consumer.poll(timeout=0.3) == 0


async def test_a_binned_and_a_booked_file_are_deleted_too(client, on, member, sample, service):
    binned = await evidence(client, member(), pdf_bytes(sample, b"a"))
    await bin_it(client, member(), binned)
    booked = await evidence(client, member(), pdf_bytes(sample, b"b"))
    for to in ("reviewed", "booked"):
        current = (await client.get(f"/v1/files/{booked['id']}", headers=member())).json()
        moved = await client.post(
            f"/v1/files/{booked['id']}/transitions",
            json={"to": to},
            headers=if_match(member(), current["version"]),
        )
        assert moved.status_code == 200, moved.text
    outcome = service.apply(release(binned["id"], booked["id"]))
    assert len(outcome.gone) == 2
    assert objects(on, binned["id"]) == objects(on, booked["id"]) == []


async def test_a_release_of_another_firm_reaches_nothing(client, on, member, sample, consumer):
    f = await evidence(client, member(), sample.pdf)
    await announce(on, event(f["id"], firm=OTHER_FIRM))
    assert await drain(consumer, 1) == 1
    assert await status_of(client, member(), f["id"]) == 200


async def test_a_failed_object_deletion_is_tried_again(desk, consumer, monkeypatch):
    client, on, member, sample = desk
    f = await evidence(client, member(), sample.pdf)
    monkeypatch.setattr(on.storage, "delete_prefix", FailsOnce(on.storage.delete_prefix))
    await announce(on, event(f["id"]))
    assert await drain(consumer, 1) == 1
    assert await status_of(client, member(), f["id"]) == 200  # the row stays with its bytes
    assert await drain(consumer, 1) == 1
    assert await status_of(client, member(), f["id"]) == 404
    assert objects(on, f["id"]) == []


async def test_the_daily_sweep_deletes_what_an_event_could_not(desk, service, worker, monkeypatch):
    client, on, member, sample = desk
    f = await evidence(client, member(), sample.pdf)
    with monkeypatch.context() as broken:
        broken.setattr(on.storage, "delete_prefix", lambda _: (_ for _ in ()).throw(OSError()))
        assert service.apply(release(f["id"])).failed == 1
    assert isinstance(worker, Worker)
    assert await worker.delete_released() == 1
    assert await worker.delete_released() == 0
    assert objects(on, f["id"]) == []


async def test_a_release_before_the_mark_is_tried_again_and_never_deletes_an_unmarked_file(
    client, on, member, sample, consumer
):
    late = await stored(client, member(), pdf_bytes(sample, b"a"), kind="other", year=2001)
    await announce(on, event(late["id"]))
    assert await drain(consumer, 1) == 1
    assert await status_of(client, member(), late["id"]) == 200
    await mark(client, member(), late["id"], "aml_evidence")  # the mark was on its way
    assert await drain(consumer, 1) == 1
    assert await status_of(client, member(), late["id"]) == 404

    never = await stored(client, member(), pdf_bytes(sample, b"b"), kind="other", year=2001)
    await announce(on, event(never["id"]))
    tries = evidence_consumer.UNMARKED_TRIES
    assert await drain(consumer, tries) == tries
    assert await consumer.poll(timeout=0.3) == 0  # given up on, acknowledged
    assert await status_of(client, member(), never["id"]) == 200


async def test_a_file_marked_again_for_another_aml_file_stays_held(
    client, on, member, sample, service
):
    f = await evidence(client, member(), sample.pdf)
    # test-quality: allow-clock compared with the real time of the mark
    outcome = service.apply(release(f["id"], at=datetime.now(UTC) - timedelta(minutes=1)))
    assert (outcome.kept, outcome.gone) == (1, [])
    assert service.sweep().gone == []
    assert (await client.get(f"/v1/files/{f['id']}", headers=member())).json()["data"]["retention"][
        "rule"
    ] == "hold"


# ---------------------------------------------------------------- other rules
async def test_a_legal_hold_of_the_entity_postpones_the_deletion(desk, partner, service):
    client, _on, member, sample = desk
    f = await evidence(client, member(), sample.pdf)
    setting = await put_setting(client, partner, legalHold=True)
    assert service.apply(release(f["id"])).kept == 1
    assert service.sweep().kept == 1
    assert await status_of(client, member(), f["id"]) == 200
    lifted = if_match(partner, setting["version"])
    await put_setting(client, lifted, legalHold=False)
    assert len(service.sweep().gone) == 1
    assert await status_of(client, member(), f["id"]) == 404


async def test_a_kind_with_its_own_period_waits_for_it_and_a_generic_one_does_not(
    client, on, member, sample, service
):
    invoice = await evidence(
        client, member(), pdf_bytes(sample, b"a"), kind="purchase_invoices", year=2026
    )
    generic = await evidence(client, member(), pdf_bytes(sample, b"b"), kind="other", year=2026)
    unsorted = await evidence(client, member(), pdf_bytes(sample, b"c"), kind=None, year=2026)
    outcome = service.apply(release(invoice["id"], generic["id"], unsorted["id"]))
    assert {str(r["id"]) for r in outcome.gone} == {generic["id"], unsorted["id"]}
    assert outcome.kept == 1
    assert service.sweep(datetime(2037, 12, 31, 12, tzinfo=UTC)).gone == []
    assert len(service.sweep(datetime(2038, 1, 1, 12, tzinfo=UTC)).gone) == 1


async def test_a_released_file_marked_again_is_held_again(client, on, member, sample, service):
    f = await evidence(client, member(), sample.pdf, kind="payroll", year=2026)
    assert service.apply(release(f["id"])).kept == 1
    again = await mark(client, member(), f["id"], "aml_evidence")
    assert again.json()["data"]["retention"]["rule"] == "hold"
    assert service.sweep(datetime(2099, 1, 1, tzinfo=UTC)).gone == []


# ---------------------------------------------------------------- detached, bad payloads, the feed
async def test_a_detached_file_stays_confidential_and_loses_the_hold(
    client, on, member, sample, consumer
):
    f = await evidence(client, member(), sample.pdf)
    await announce(on, event(f["id"], reason=DETACHED))
    await announce(on, event(f["id"], reason=DETACHED))
    assert await drain(consumer, 2) == 2
    assert await consumer.poll(timeout=0.3) == 0
    data = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()
    assert (data["data"]["confidential"], data["data"]["confidentialReason"]) == (True, "firm")
    assert data["data"]["retention"]["rule"] == "BG-2:other"
    assert objects(on, f["id"])
    url = f"/v1/files/{f['id']}/confidential"
    unmarked = await client.delete(url, headers=if_match(member(), data["version"]))
    assert unmarked.status_code == 200  # a member decides again


async def test_an_unreadable_event_or_an_unknown_reason_deletes_nothing(
    client, on, member, sample, consumer
):
    f = await evidence(client, member(), sample.pdf)
    good = event(f["id"])
    for body in (
        b"not json",
        {**good, "reason": "something_new"},
        {**good, "firmId": "firm-1"},
        {**good, "documentIds": f["id"]},
        {k: v for k, v in good.items() if k != "occurredAt"},
    ):
        await announce(on, body)
    assert await drain(consumer, 5) == 5
    assert await consumer.poll(timeout=0.3) == 0
    assert await status_of(client, member(), f["id"]) == 200


async def test_a_newer_event_with_unknown_fields_is_read(client, on, member, sample, consumer):
    f = await evidence(client, member(), sample.pdf)
    await announce(on, {**event(f["id"]), "schemaVersion": 2, "fieldFromTheFuture": {"a": 1}})
    assert await drain(consumer, 1) == 1
    assert await status_of(client, member(), f["id"]) == 404


async def test_the_search_feed_forgets_a_deleted_file_and_the_logs_tell_nothing(
    desk, service, monkeypatch, caplog
):
    client, on, member, sample = desk
    f = await evidence(client, member(), sample.pdf)
    bus = RecordingBus()
    with caplog.at_level("INFO"):
        outcome = service.apply(release(f["id"]))
    monkeypatch.setattr(on.bus, "publish", bus.publish)
    await service.publish(outcome.gone)
    sent = bus.sent
    assert [s for s, _ in sent] == [on.settings.search_subject("removed")]
    assert problems("search.doc.removed.v1", sent[0][1]) == []
    assert "label" not in sent[0][1]
    assert sent[0][1]["eventId"] == removed_from_search(outcome.gone[0])["eventId"]
    records = [r for r in caplog.records if r.name.startswith("docscan.firm.evidence")]
    assert records
    assert not [r for r in records if any(w in r.getMessage().lower() for w in TELLING)]


async def test_the_sweep_policy_shows_released_rows_only(client, on, member, sample, service):
    waiting = await evidence(client, member(), pdf_bytes(sample, b"a"), kind="payroll", year=2026)
    await evidence(client, member(), pdf_bytes(sample, b"b"))
    service.apply(release(waiting["id"]))
    with on.db.pool.connection() as c, c.transaction():
        c.execute("select set_config('app.sweep', 'aml_released', true)")
        seen = [str(r["id"]) for r in c.execute("select id from firm_file").fetchall()]
        changed = c.execute("delete from firm_file").rowcount
    assert (seen, changed) == ([waiting["id"]], 0)
