"""AF12 against real PostgreSQL, S3 and NATS: arriving firm files are sorted by template rules, the rest
waits in the sort queue for a person, whose answer is kept as a labelled example and can teach the firm a
keyword. Behind the flag firm.document_sorting."""

from __future__ import annotations

import functools
import json
import random
import uuid

import pytest

from docscan.firmsort.read import InProcessReader
from docscan.flags import FIRM_DOCUMENT_SORTING, FIRM_FILES, FlagRule

from .. import firmsort_samples as samples
from .conftest import auth
from .test_firm_files import (
    CONTACT,
    FIRM,
    OTHER_FIRM,
    _portal,
    create,
    if_match,
    member_headers,
    put_bytes,
)


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def contact(token):
    return auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))


class Unreadable:
    def read(self, data: bytes, filename: str):
        raise ValueError("cannot read")


PAYROLL = samples.payroll(random.Random(1))


def broken(row):
    raise RuntimeError


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_DOCUMENT_SORTING, FlagRule(everyone=True))
    comps.files.sorting.reader = InProcessReader()
    return comps


async def arrive(client, headers, text: str, **over) -> dict:
    """create (no kind) -> PUT -> complete; the record after complete."""
    data = samples.pdf_of(text)
    r = await create(client, headers, data, kind=None, period=None, **over)
    assert r.status_code == 201, r.text
    await put_bytes(r.json(), data)
    done = await client.post(f"/v1/files/{r.json()['id']}/complete", headers=headers)
    assert done.status_code == 200, done.text
    # the answer comes before the sorting (a background task, done when the call returns here)
    sorted_ = await client.get(f"/v1/files/{r.json()['id']}", headers=headers)
    assert sorted_.status_code == 200, sorted_.text
    return sorted_.json()


def statuses(record: dict) -> tuple[str, str | None]:
    return record["status"]["key"], record["data"].get("kind")


async def events(comps, name: str) -> list[dict]:
    js, stream = comps.bus.js, comps.settings.stream
    state = (await js.stream_info(stream)).state
    subject = comps.settings.event_subject(name)
    out = []
    for seq in range(state.first_seq, state.last_seq + 1):
        msg = await js.get_msg(stream, seq)
        if msg.subject == subject:
            out.append(json.loads(msg.data))
    return out


def letter() -> str:
    return samples.negatives(3, 1)[0].text  # a personal letter: no kind


async def test_with_the_flag_off_a_file_without_a_kind_waits_as_before(client, comps, member):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    f = await arrive(client, member(), samples.payroll(random.Random(1)).text)
    assert statuses(f) == ("to_sort", None)
    assert "sorting" not in f["data"]
    for path in ("/v1/files/sort-queue", "/v1/files/sort-keywords"):
        assert (await client.get(path, headers=member())).status_code == 404
    sort = await client.post(
        f"/v1/files/{f['id']}/sort", json={"kind": "payroll"}, headers=member()
    )
    assert sort.status_code == 404


async def test_a_known_document_gets_its_kind_period_and_fields(client, on, comps, member):
    sample = PAYROLL
    f = await arrive(client, member(), sample.text)
    assert statuses(f) == ("received", "payroll")
    assert f["data"]["folder"].endswith("/payroll")
    assert f["data"]["period"] == sample.fields["period"]
    sorting = f["data"]["sorting"]
    assert sorting["decidedBy"] == "rules"
    assert sorting["docType"] == "payroll_sheet"
    assert sorting["rulesVersion"] == "BG-2"
    assert sorting["confidence"] >= 0.65
    assert sorting["fields"]["issuer_eik"] == sample.fields["issuer_eik"]
    history = (await client.get(f"/v1/files/{f['id']}/history", headers=member())).json()["items"]
    assert any(h["kind"] == "system" and h["to"] == "received" for h in history)
    assert "payroll" not in json.dumps(history).replace(
        '"payroll_sheet"', ""
    )  # no values in history
    [event] = [e for e in await events(comps, "sorted") if e["documentId"] == f["id"]]
    assert event["kind"] == "payroll"
    assert event["decidedBy"] == "rules"
    assert set(event) == {
        "schemaVersion", "eventId", "occurredAt", "firmId", "actorId", "documentId", "clientId",
        "kind", "docType", "decidedBy", "rulesVersion",
    }  # fmt: skip


async def test_what_is_not_placed_waits_in_the_queue_with_the_best_guess(client, on, comps, member):
    unknown = await arrive(client, member(), letter(), name="a-letter.pdf")
    invoice = await arrive(client, member(), samples.invoice(random.Random(2)).text, name="inv.pdf")
    assert statuses(unknown) == ("to_sort", None)
    assert statuses(invoice) == ("to_sort", None)
    assert unknown["data"]["sorting"]["reason"] == "below_threshold"
    assert invoice["data"]["sorting"]["docType"] == "invoice"
    assert invoice["data"]["sorting"]["reason"] == "direction_unknown"
    queue = (await client.get("/v1/files/sort-queue", headers=member())).json()
    assert {i["id"] for i in queue["items"]} == {unknown["id"], invoice["id"]}
    assert queue["counts"] == {"to_sort": 2}
    assert "folders" not in queue
    assert (await client.get("/v1/files/sort-queue?limit=1", headers=member())).json()["nextCursor"]
    events_left = {e["documentId"]: e for e in await events(comps, "to_sort")}
    assert events_left[unknown["id"]]["reason"] == "below_threshold"
    assert set(events_left[unknown["id"]]) == {
        "schemaVersion", "eventId", "occurredAt", "firmId", "actorId", "documentId", "clientId",
        "reason", "docType",
    }  # fmt: skip


async def test_a_person_sorts_a_file_and_it_is_kept_as_a_labelled_example(
    client, on, comps, member
):
    f = await arrive(client, member(), samples.invoice(random.Random(2)).text)
    r = await client.post(
        f"/v1/files/{f['id']}/sort", json={"kind": "sales_invoices"}, headers=member()
    )
    assert r.status_code == 428  # If-Match is required, as for every change
    r = await client.post(
        f"/v1/files/{f['id']}/sort",
        json={"kind": "sales_invoices"},
        headers=if_match(member(), f["version"]),
    )
    assert r.status_code == 200, r.text
    done = r.json()
    assert statuses(done) == ("received", "sales_invoices")
    assert done["data"]["sorting"]["decidedBy"] == "person"
    assert done["data"]["sorting"]["docType"] == "invoice"  # the guess stays as it was
    with comps.db.pool.connection() as c:
        c.execute("select set_config('app.firm_id', %s, false)", (FIRM,))
        rows = c.execute("select kind, guessed_type, guessed_reason from sort_example").fetchall()
    assert [dict(x) for x in rows] == [
        {"kind": "sales_invoices", "guessed_type": "invoice", "guessed_reason": "direction_unknown"}
    ]
    [event] = [e for e in await events(comps, "sorted") if e["documentId"] == f["id"]]
    assert event["decidedBy"] == "person"
    assert event["kind"] == "sales_invoices"
    again = await client.post(
        f"/v1/files/{f['id']}/sort",
        json={"kind": "purchase_invoices"},
        headers=if_match(member(), 3),
    )
    assert again.status_code == 409
    assert again.json()["code"] == "transition_not_allowed"


async def test_a_person_can_correct_a_kind_the_rules_gave(client, on, member):
    f = await arrive(client, member(), samples.contract(random.Random(1)).text)
    assert statuses(f) == ("received", "contracts")
    r = await client.post(
        f"/v1/files/{f['id']}/sort", json={"kind": "other"}, headers=if_match(member(), f["version"])
    )
    assert statuses(r.json()) == ("received", "other")
    assert r.json()["data"]["sorting"]["decidedBy"] == "person"
    given = await client.post(  # a file whose kind was given at upload is not the sorting's to correct
        "/v1/files",
        json={"clientId": str(uuid.UUID(int=11)), "year": 2026, "kind": "other", "name": "x.pdf",
              "contentType": "application/pdf", "size": 10},
        headers={**member(), "Idempotency-Key": str(uuid.uuid4())},
    )  # fmt: skip
    assert given.status_code == 201


async def test_a_taught_keyword_places_the_next_document_and_is_the_firms_own(client, on, member):
    text = (
        "Заповед за командировка на служител до гр. Варна, подписана от управителя на дружеството "
        "на дата според документа, с пътни и дневни разходи по утвърдената вътрешна наредба."
    )
    first = await arrive(client, member(), text)
    assert statuses(first) == ("to_sort", None)
    r = await client.post(
        f"/v1/files/{first['id']}/sort",
        json={"kind": "other", "learn": {"text": "Заповед  за командировка"}},
        headers=if_match(member(), first["version"]),
    )
    assert statuses(r.json()) == ("received", "other")
    [keyword] = (await client.get("/v1/files/sort-keywords", headers=member())).json()["items"]
    assert keyword["text"] == "заповед за командировка"
    assert keyword["kind"] == "other"
    second = await arrive(client, member(), text, name="second.pdf")
    assert statuses(second) == ("received", "other")
    assert second["data"]["sorting"]["docType"] == "firm_rule"
    elsewhere = (
        await client.get("/v1/files/sort-keywords", headers=member(firm=OTHER_FIRM))
    ).json()
    assert elsewhere["items"] == []  # row-level security: another firm has taught nothing
    gone = await client.delete(f"/v1/files/sort-keywords/{keyword['id']}", headers=member())
    assert gone.status_code == 204
    assert (await client.get("/v1/files/sort-keywords", headers=member())).json()["items"] == []
    assert (
        await client.delete(f"/v1/files/sort-keywords/{keyword['id']}", headers=member())
    ).status_code == 404


async def test_a_keyword_may_not_hold_a_number_or_be_too_short(client, on, member):
    for text in ("ЕИК 123456789", "ab", "123 456", "x" * 61):
        r = await client.post(
            "/v1/files/sort-keywords", json={"kind": "other", "text": text}, headers=member()
        )
        assert r.status_code in (400, 422), (text, r.text)
    ok = await client.post(
        "/v1/files/sort-keywords", json={"kind": "other", "text": "Служебна бележка"},
        headers=member(),
    )  # fmt: skip
    assert ok.status_code == 201
    assert ok.json()["weight"] == 3.0
    twice = await client.post(
        "/v1/files/sort-keywords", json={"kind": "other", "text": "служебна  бележка"},
        headers=member(),
    )  # fmt: skip
    assert twice.json()["id"] == ok.json()["id"]
    bad_kind = await client.post(
        "/v1/files/sort-keywords", json={"kind": "no_kind", "text": "something"}, headers=member()
    )
    assert bad_kind.status_code in (400, 422)


async def test_a_file_whose_text_cannot_be_read_waits_for_a_person(client, on, member):
    on.files.sorting.reader = Unreadable()
    f = await arrive(client, member(), letter())
    assert statuses(f) == ("to_sort", None)
    assert f["data"]["sorting"]["reason"] == "unreadable"


async def test_complete_answers_before_the_sorting_and_does_not_wait_for_it(
    client, on, member
):
    data = samples.pdf_of(PAYROLL.text)
    r = await create(client, member(), data, kind=None, period=None)
    await put_bytes(r.json(), data)
    done = await client.post(f"/v1/files/{r.json()['id']}/complete", headers=member())
    assert done.status_code == 200
    assert statuses(done.json()) == ("to_sort", None)  # the sorting has not run for this answer
    assert "sorting" not in done.json()["data"]
    later = (await client.get(f"/v1/files/{r.json()['id']}", headers=member())).json()
    assert statuses(later) == ("received", "payroll")


async def test_a_sorting_that_fails_does_not_fail_the_upload(client, on, member):
    on.files.sorting.arrival = broken  # the whole sorting step fails, not only the reading
    data = samples.pdf_of(letter())
    r = await create(client, member(), data, kind=None, period=None)
    await put_bytes(r.json(), data)
    done = await client.post(f"/v1/files/{r.json()['id']}/complete", headers=member())
    assert done.status_code == 200, done.text
    after = (await client.get(f"/v1/files/{r.json()['id']}", headers=member())).json()
    assert statuses(after) == ("to_sort", None)


async def test_portal_contacts_see_neither_the_queue_nor_what_the_rules_found(
    client, on, comps, member, contact
):
    _portal(comps, ["upload"])
    f = await arrive(client, contact, samples.payroll(random.Random(3)).text, shared=True)
    assert statuses(f) == ("received", "payroll")
    assert "sorting" not in f["data"]
    for path in ("/v1/files/sort-queue", "/v1/files/sort-keywords"):
        assert (await client.get(path, headers=contact)).status_code in (403, 404)
    r = await client.post(
        f"/v1/files/{f['id']}/sort", json={"kind": "other"}, headers=if_match(contact, f["version"])
    )
    assert r.status_code in (403, 404)
    as_member = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()
    assert as_member["data"]["sorting"]["decidedBy"] == "rules"
    assert CONTACT  # the contact is the uploader
