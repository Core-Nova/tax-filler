"""AF52: ``GET /v1/record-kinds`` serves the file lifecycle as the code enforces it. Every pair of
statuses is tried through the machines the code moves files with (``FILES`` for members,
``ARRIVALS`` for the service): a pair is served exactly when a machine finds a move for it."""

from __future__ import annotations

import itertools

import pytest

from docscan.firm.model import ARRIVALS, FILES, TONES, UPLOADING, record_kinds
from docscan.schemas.problems import ProblemError
from docscan.schemas.records import MachineDefinitionError, Move, StateMachine

MACHINES = (FILES, ARRIVALS)


def _file() -> dict:
    [kind] = record_kinds()
    return kind


def _allows(machine: StateMachine, start: str, to: str) -> bool:
    try:
        return machine.move(start, to, system=True).to == to
    except ProblemError:
        return False


def _reachable(kind: dict) -> set[str]:
    seen = {kind["initialStatus"]}
    grew = True
    while grew:
        reached = {t["to"] for t in kind["transitions"] if set(t["from"]) & seen}
        grew = not reached <= seen
        seen |= reached
    return seen


def test_the_service_owns_one_kind_the_file_starting_in_uploading():
    kind = _file()
    assert kind["type"] == "file"
    assert kind["initialStatus"] == UPLOADING
    keys = [s["key"] for s in kind["statuses"]]
    assert keys[0] == UPLOADING
    assert sorted(keys) == sorted(TONES)
    assert {s["key"]: s["tone"] for s in kind["statuses"]} == TONES


def test_the_served_transitions_are_exactly_the_moves_the_machines_allow():
    served = {(start, t["to"]) for t in _file()["transitions"] for start in t["from"]}
    enforced = {
        (start, to)
        for start, to in itertools.product(TONES, TONES)
        if any(_allows(m, start, to) for m in MACHINES)
    }
    assert served == enforced


def test_every_status_is_reached_from_the_initial_one_by_a_served_move():
    kind = _file()
    assert _reachable(kind) == {s["key"] for s in kind["statuses"]}


def test_terminal_marks_the_statuses_no_move_leaves():
    terminal = {s["key"] for s in _file()["statuses"] if s["terminal"]}
    assert terminal == {"rejected"}


def test_the_service_moves_are_automatic_and_name_what_makes_them():
    moves = {t["key"]: t for t in _file()["transitions"]}
    assert moves["accept"]["automatic"] == "upload.checked"
    assert moves["reject"] == {
        "key": "reject",
        "from": ["uploading"],
        "to": "rejected",
        "permission": "job.write",
        "input": [],
        "automatic": "upload.checked",
    }
    assert moves["classify"]["automatic"] == "sorting.rules"
    assert "automatic" not in moves["check"]
    assert moves["unreadable"]["input"] == ["comment"]


def test_a_member_is_never_offered_nor_allowed_an_automatic_move():
    assert ARRIVALS.actions(UPLOADING) == []
    with pytest.raises(ProblemError) as refused:
        ARRIVALS.move(UPLOADING, "received")
    assert (refused.value.status, refused.value.code) == (403, "permission_missing")
    assert ARRIVALS.move(UPLOADING, "received", system=True).key == "accept"
    with pytest.raises(ProblemError) as none:
        FILES.move(UPLOADING, "received")
    assert none.value.code == "transition_not_allowed"


def test_one_key_leaving_several_statuses_is_one_served_move():
    machine = StateMachine(
        tones={"a": "info", "b": "info", "c": "danger"},
        moves={"a": (Move("drop", "c"),), "b": (Move("drop", "c"),)},
        permission="p",
    )
    [drop] = machine.lifecycle("x", "a")["transitions"]
    assert drop["from"] == ["a", "b"]


def test_a_machine_refuses_statuses_without_a_tone_and_an_unknown_initial_status():
    with pytest.raises(MachineDefinitionError, match="without a tone"):
        StateMachine(tones={"a": "info"}, moves={"a": (Move("go", "b"),)})
    with pytest.raises(MachineDefinitionError, match="unknown initial status"):
        FILES.lifecycle("file", "nothing")
