"""V43: a mark as evidence is provisional until compliance-service confirms that an AML file
references the file, against real PostgreSQL, S3 and NATS. No answer keeps the hold; "not referenced"
ends the hold only, for the very mark asked about; repeats, late and out-of-order answers are
harmless; evidence marked before this change is never asked about."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
import pytest_asyncio

from docscan.firm.evidence import DETACHED
from docscan.firm.evidence_consumer import EvidenceCheckedConsumer
from docscan.firm.repository import FirmDatabase

from ..contract.test_event_contract import RecordingBus, problems
from .test_confidential_files import mark
from .test_document_store import age_bin, bin_it, purge_of
from .test_evidence_hold import (  # noqa: F401  (fixtures)
    desk,
    drain,
    evidence,
    member,
    objects,
    on,
    release,
    service,
    status_of,
)
from .test_firm_files import FIRM, OTHER_FIRM

# test-quality: allow-clock marks carry the real time; the question comes hours later
SOON = datetime.now(UTC) + timedelta(hours=3)


@pytest_asyncio.fixture
async def checked(on, service) -> EvidenceCheckedConsumer:  # noqa: F811
    c = EvidenceCheckedConsumer(on.settings, on.bus, service)
    await c.setup()
    return c


@pytest.fixture
def held(desk):  # noqa: F811
    return Held(*desk)


class Held:
    """One file marked as evidence, and what the tests ask of it."""

    def __init__(self, client, comps, member, sample):  # noqa: F811
        self.client, self.comps, self.member, self.pdf = client, comps, member, sample.pdf
        self.id = ""

    async def make(self) -> str:
        self.id = (await evidence(self.client, self.member(), self.pdf))["id"]
        return self.id

    async def again(self) -> None:
        assert (await mark(self.client, self.member(), self.id, "aml_evidence")).status_code == 200

    async def data(self) -> dict:
        r = await self.client.get(f"/v1/files/{self.id}", headers=self.member())
        return r.json()["data"]

    async def rule(self) -> str:
        return (await self.data())["retention"]["rule"]

    def marked_before_this_change(self) -> None:
        with FirmDatabase(self.comps.db).bound(FIRM) as c:
            c.execute("update firm_file set aml_unconfirmed = false where id = %s", (self.id,))


def answer(question: dict, referenced: bool, firm: str = FIRM) -> dict:
    return {
        "eventId": str(uuid.uuid4()),
        "occurredAt": "2026-12-31T10:00:00Z",
        "firmId": firm,
        "items": [{**i, "referenced": referenced} for i in question["items"]],
    }


async def send(comps, body: dict | bytes) -> None:
    data = body if isinstance(body, bytes) else json.dumps(body).encode()
    await comps.bus.js.publish(comps.settings.evidence_checked_subject, data)


async def test_only_an_old_enough_mark_is_asked_about_and_again_until_answered(held, service):  # noqa: F811
    file_id = await held.make()
    assert service.questions() == []  # the reference may be on its way
    for _ in range(2):
        (question,) = service.questions(SOON)
        assert question["firmId"] == FIRM
        assert [i["documentId"] for i in question["items"]] == [file_id]
        assert problems("document.evidence_unconfirmed", question) == []
    assert await held.rule() == "hold"  # no answer: held, however long
    await bin_it(held.client, held.member(), {"id": file_id})
    age_bin(held.comps, file_id, 400)
    assert purge_of(held.comps).sweep()[0].deleted == 0


async def test_the_worker_asks_on_the_bus(held, worker, monkeypatch):
    await held.make()
    with FirmDatabase(held.comps.db).bound(FIRM) as c:
        c.execute("update firm_file set aml_evidence_at = aml_evidence_at - interval '2 hours'")
    bus = RecordingBus()
    monkeypatch.setattr(held.comps.bus, "publish", bus.publish)
    assert await worker.ask_about_marks() == 1
    assert [s for s, _ in bus.sent] == [held.comps.settings.event_subject("evidence_unconfirmed")]


async def test_a_referenced_file_is_confirmed_and_never_asked_about_again(held, service, checked):  # noqa: F811
    await held.make()
    (question,) = service.questions(SOON)
    for _ in range(2):  # delivered twice
        await send(held.comps, answer(question, True))
    assert await drain(checked, 2) == 2
    assert service.questions(SOON) == []
    await send(held.comps, answer(question, False))  # a contrary answer that comes late
    assert await drain(checked, 1) == 1
    assert await checked.poll(timeout=0.3) == 0
    assert await held.rule() == "hold"


async def test_without_a_reference_only_the_hold_ends(held, service, checked):  # noqa: F811
    file_id = await held.make()
    (question,) = service.questions(SOON)
    for _ in range(2):
        await send(held.comps, answer(question, False))
    assert await drain(checked, 2) == 2
    data = await held.data()
    assert (data["confidential"], data["confidentialReason"]) == (True, "firm")
    assert data["retention"]["rule"] == "BG-2:other"
    assert objects(held.comps, file_id)
    assert service.questions(SOON) == []


async def test_an_answer_about_an_earlier_mark_changes_nothing(held, service, checked):  # noqa: F811
    await held.make()
    (question,) = service.questions(SOON)
    await held.again()  # attached once more while the question was on its way
    await send(held.comps, answer(question, False))
    await send(held.comps, answer(question, True))
    assert await drain(checked, 2) == 2
    assert await held.rule() == "hold"
    (renewed,) = service.questions(SOON)  # still provisional: neither answer was about this mark
    assert renewed["items"][0]["markedAt"] > question["items"][0]["markedAt"]


async def test_an_answer_before_the_mark_or_for_another_firm_changes_nothing(
    held,
    service,  # noqa: F811
    checked,
):
    file_id = await held.make()
    early = {"items": [{"documentId": file_id, "markedAt": "2026-01-01T00:00:00Z"}]}
    (question,) = service.questions(SOON)
    for body in (answer(early, False), answer(early, True), answer(question, False, OTHER_FIRM)):
        await send(held.comps, body)
    assert await drain(checked, 3) == 3
    assert await held.rule() == "hold"
    assert len(service.questions(SOON)) == 1


async def test_a_lost_answer_is_tried_again(held, service, checked, monkeypatch):  # noqa: F811
    await held.make()
    (question,) = service.questions(SOON)
    monkeypatch.setattr("docscan.firm.evidence_consumer.FIRST_RETRY", 0.05)
    with monkeypatch.context() as broken:
        broken.setattr(service.repo, "end_provisional_hold", _database_away)
        await send(held.comps, answer(question, False))
        assert await drain(checked, 1) == 1
    assert await held.rule() == "hold"
    assert await drain(checked, 1) == 1
    assert (await held.data())["confidentialReason"] == "firm"


def _database_away(*_: object) -> bool:
    raise OSError


@pytest.mark.parametrize("referenced", [True, False])
async def test_a_release_that_overtakes_the_answer_wins(held, service, checked, referenced):  # noqa: F811
    file_id = await held.make()
    (question,) = service.questions(SOON)
    assert len(service.apply(release(file_id)).gone) == 1
    await send(held.comps, answer(question, referenced))
    assert await drain(checked, 1) == 1
    assert await checked.poll(timeout=0.3) == 0
    assert await status_of(held.client, held.member(), file_id) == 404


async def test_a_released_file_that_waits_is_neither_asked_about_nor_kept_by_an_answer(
    held,
    service,  # noqa: F811
):
    file_id = await held.make()
    (question,) = service.questions(SOON)
    with FirmDatabase(held.comps.db).bound(FIRM) as c:
        c.execute("update firm_file set kind = 'payroll', year = 2026 where id = %s", (file_id,))
    assert service.apply(release(file_id)).kept == 1
    assert service.questions(SOON) == []
    from_event = [(i["documentId"], i["markedAt"]) for i in question["items"]]
    marked = datetime.fromisoformat(from_event[0][1])
    assert not service.repo.end_provisional_hold(FIRM, uuid.UUID(file_id), marked, "system:test")
    assert len(service.sweep(datetime(2099, 1, 1, tzinfo=UTC)).gone) == 1


async def test_a_detached_file_marked_a_moment_ago_is_asked_about_first(held, service):  # noqa: F811
    file_id = await held.make()
    held.marked_before_this_change()
    # test-quality: allow-clock a release decided in the same moments as the mark
    service.apply(release(file_id, reason=DETACHED, at=datetime.now(UTC)))
    assert await held.rule() == "hold"
    assert len(service.questions(SOON)) == 1


async def test_evidence_from_before_this_change_is_never_asked_about(held, service):  # noqa: F811
    await held.make()
    held.marked_before_this_change()
    assert service.questions(SOON) == []
    assert await held.rule() == "hold"


async def test_an_unreadable_answer_changes_nothing(held, service, checked):  # noqa: F811
    await held.make()
    (question,) = service.questions(SOON)
    good = answer(question, False)
    for body in (
        b"not json",
        b"[]",
        {**good, "firmId": "firm-1"},
        {**good, "items": [{**good["items"][0], "referenced": "no"}]},
        {**good, "items": [{**good["items"][0], "markedAt": "2026-01-01T00:00:00"}]},
        {k: v for k, v in good.items() if k != "items"},
    ):
        await send(held.comps, body)
    assert await drain(checked, 6) == 6
    assert await checked.poll(timeout=0.3) == 0
    assert await held.rule() == "hold"


async def test_the_question_sweep_sees_provisional_rows_only(held):
    file_id = await held.make()
    await held.make()
    held.marked_before_this_change()
    with held.comps.db.pool.connection() as c, c.transaction():
        c.execute("select set_config('app.sweep', 'aml_unconfirmed', true)")
        seen = [str(r["id"]) for r in c.execute("select id from firm_file").fetchall()]
        changed = c.execute("update firm_file set aml_unconfirmed = false").rowcount
    assert (seen, changed) == ([file_id], 0)
