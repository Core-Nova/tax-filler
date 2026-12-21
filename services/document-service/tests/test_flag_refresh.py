"""The flag snapshot fetcher: token, polling, last good snapshot, env + snapshot merge."""

import asyncio
import json
from unittest.mock import MagicMock

import httpx
import pytest

from docscan.config import Settings
from docscan.events.flag_refresh import FlagRefresher, build_flag_refresher
from docscan.events.worker import Worker
from docscan.flags import BARCODES, FIRM_BIN_PURGE, FIRM_FILES, MALWARE_SCAN, FlagStore

FIRM_FILES_ONLY = {"flags": [{"key": FIRM_FILES, "type": "boolean", "rule": {"everyone": True}}]}


class FakeAdmin:
    """Identity's token endpoint and admin-service's snapshot endpoint behind one MockTransport."""

    def __init__(self):
        self.snapshot: dict | None = FIRM_FILES_ONLY
        self.snapshot_status = 200
        self.token_status = 200
        self.expires_in: int = 300
        self.requests: list[httpx.Request] = []
        self.tokens_issued = 0

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.url.path == "/oauth2/token":
            if self.token_status != 200:
                return httpx.Response(self.token_status)
            self.tokens_issued += 1
            body = {"access_token": f"tok-{self.tokens_issued}", "expires_in": self.expires_in}
            return httpx.Response(200, json=body)
        if self.snapshot_status != 200:
            return httpx.Response(self.snapshot_status)
        return httpx.Response(200, content=json.dumps(self.snapshot))

    @property
    def snapshot_calls(self) -> list[httpx.Request]:
        return [r for r in self.requests if r.url.path == "/v1/flags/snapshot"]


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


class Sleeper:
    """A sleep that reports each call and then waits to be released."""

    def __init__(self):
        self.ticks = asyncio.Queue[None]()
        self.release = asyncio.Event()

    async def sleep(self, seconds: float) -> None:
        assert seconds == 30
        await self.ticks.put(None)
        await self.release.wait()


def settings(**kw) -> Settings:
    base = {
        "flags_admin_url": "http://admin.test",
        "flags_token_url": "http://identity.test/oauth2/token",
        "flags_client_secret": "not-a-real-secret",
        "flags_environment": "dev",
    }
    return Settings(**{**base, **kw})


def build(admin: FakeAdmin, clock: Clock, store: FlagStore | None = None, **kw):
    store = store or FlagStore()
    refresher = build_flag_refresher(
        settings(**kw), store, transport=httpx.MockTransport(admin), clock=clock
    )
    assert refresher is not None
    return store, refresher


def test_disabled_when_unconfigured():
    store = FlagStore()
    assert build_flag_refresher(Settings(), store) is None
    for missing in ("flags_admin_url", "flags_token_url", "flags_client_secret"):
        assert build_flag_refresher(settings(**{missing: ""}), store) is None


def test_first_fetch_sends_a_client_credentials_token_and_takes_the_snapshot():
    admin, clock = FakeAdmin(), Clock()
    store, refresher = build(admin, clock)
    assert store.enabled(FIRM_FILES, "firm-1") is False
    assert refresher.refresh() is True
    assert store.enabled(FIRM_FILES, "firm-1") is True
    token_request, snapshot_request = admin.requests
    assert token_request.headers["authorization"].startswith("Basic ")
    form = token_request.content.decode()
    assert "grant_type=client_credentials" in form
    assert "scope=flags%3Aread" in form
    assert snapshot_request.headers["authorization"] == "Bearer tok-1"
    assert snapshot_request.url.params["environment"] == "dev"


def test_the_token_is_reused_until_shortly_before_it_expires():
    admin, clock = FakeAdmin(), Clock()
    _, refresher = build(admin, clock)
    refresher.refresh()
    clock.now += 200
    refresher.refresh()
    assert admin.tokens_issued == 1
    clock.now += 80  # 280 s of 300: inside the 30 s renewal margin
    refresher.refresh()
    assert admin.tokens_issued == 2
    assert admin.snapshot_calls[-1].headers["authorization"] == "Bearer tok-2"


def test_a_refresh_replaces_the_rules():
    admin, clock = FakeAdmin(), Clock()
    store, refresher = build(admin, clock)
    refresher.refresh()
    admin.snapshot = {"flags": [{"key": FIRM_FILES, "rule": {"allowList": ["firm-2"]}}]}
    assert refresher.refresh() is True
    assert store.enabled(FIRM_FILES, "firm-1") is False
    assert store.enabled(FIRM_FILES, "firm-2") is True


@pytest.mark.parametrize("failure", ["token", "snapshot", "unauthorized", "garbage"])
def test_a_failure_keeps_the_last_good_snapshot(failure):
    admin, clock = FakeAdmin(), Clock()
    store, refresher = build(admin, clock)
    refresher.refresh()
    clock.now += 1000  # the token has expired, so a token failure is reachable
    if failure == "token":
        admin.token_status = 500
    elif failure == "snapshot":
        admin.snapshot_status = 503
    elif failure == "unauthorized":
        admin.snapshot_status = 401
    else:
        admin.snapshot = ["not", "an", "object"]  # type: ignore[assignment]
    assert refresher.refresh() is False
    assert store.enabled(FIRM_FILES, "firm-1") is True


def test_a_refused_token_is_asked_for_again():
    admin, clock = FakeAdmin(), Clock()
    _, refresher = build(admin, clock)
    refresher.refresh()
    admin.snapshot_status = 401
    refresher.refresh()
    admin.snapshot_status = 200
    assert refresher.refresh() is True
    assert admin.tokens_issued == 2


def test_the_first_fetch_failing_leaves_the_defaults():
    admin, clock = FakeAdmin(), Clock()
    admin.snapshot_status = 500
    store, refresher = build(admin, clock)
    assert refresher.refresh() is False
    assert store.enabled(FIRM_FILES, "firm-1") is False


def test_the_environment_list_is_a_floor_under_the_snapshot():
    admin, clock = FakeAdmin(), Clock()
    store = FlagStore()
    store.enable([MALWARE_SCAN])
    admin.snapshot = {
        "flags": [
            {"key": MALWARE_SCAN, "rule": {"allowList": ["x"]}},  # narrower: the environment wins
            {"key": FIRM_BIN_PURGE, "rule": {"allowList": ["firm-1"]}},
        ]
    }
    store, refresher = build(admin, clock, store)
    refresher.refresh()
    assert store.enabled(MALWARE_SCAN, "anyone") is True
    assert store.enabled(FIRM_BIN_PURGE, "firm-1") is True
    assert store.enabled(FIRM_BIN_PURGE, "firm-2") is False
    assert store.enabled(BARCODES, "doc-1") is False  # not in the snapshot: the registry default


def test_unknown_and_non_boolean_flags_are_ignored():
    admin, clock = FakeAdmin(), Clock()
    admin.snapshot = {
        "flags": [
            {"key": "nope.such", "type": "boolean", "rule": {"everyone": True}},
            {"key": FIRM_FILES, "type": "variant", "rule": {"everyone": True}},
            {"key": BARCODES, "type": "boolean", "rule": {"everyone": True}},
            {"no": "key"},
            "junk",
        ]
    }
    store, refresher = build(admin, clock)
    assert refresher.refresh() is True
    assert store.enabled("nope.such", "s") is False
    assert store.enabled(FIRM_FILES, "s") is False
    assert store.enabled(BARCODES, "s") is True


def test_targeting_follows_the_shared_evaluation():
    admin, clock = FakeAdmin(), Clock()
    admin.snapshot = {
        "flags": [{"key": FIRM_FILES, "rule": {"percentage": 100, "roles": ["ADMIN"]}}]
    }
    store, refresher = build(admin, clock)
    refresher.refresh()
    assert store.enabled(FIRM_FILES, "firm-1") is True
    assert store.enabled(FIRM_FILES, None) is False
    assert store.enabled(FIRM_FILES, None, ["ADMIN"]) is True


async def test_the_loop_polls_on_the_interval_and_stops_cleanly():
    admin, clock = FakeAdmin(), Clock()
    sleeper = Sleeper()
    ticks, release = sleeper.ticks, sleeper.release
    store, refresher = build(admin, clock)
    refresher._sleep = sleeper.sleep
    refresher.start()
    refresher.start()  # a second start does nothing
    await asyncio.wait_for(ticks.get(), 5)
    assert store.enabled(FIRM_FILES, "firm-1") is True
    assert len(admin.snapshot_calls) == 1
    release.set()
    await asyncio.wait_for(ticks.get(), 5)
    assert len(admin.snapshot_calls) == 2
    await refresher.stop()
    await refresher.stop()
    assert refresher._task is None


async def test_stop_without_start_is_fine():
    _, refresher = build(FakeAdmin(), Clock())
    await refresher.stop()


def test_refresher_can_be_built_by_hand_with_a_failing_source():
    class Down:
        def fetch(self):
            from docscan.clients.flag_snapshot import SnapshotUnavailableError

            raise SnapshotUnavailableError("down")

    store = FlagStore()
    store.enable([FIRM_FILES])
    assert FlagRefresher(store, Down(), 30).refresh() is False
    assert store.enabled(FIRM_FILES, "s") is True


def test_the_secret_is_not_in_the_settings_repr():
    assert "not-a-real-secret" not in repr(settings())


async def test_an_unexpected_error_does_not_end_the_polling(caplog):
    class Broken:
        def __init__(self):
            self.calls = 0

        def fetch(self):
            self.calls += 1
            raise ValueError("not-a-real-secret")  # must not reach the log

    sleeper, source = Sleeper(), Broken()
    store = FlagStore()
    refresher = FlagRefresher(store, source, 30, sleep=sleeper.sleep)
    refresher.start()
    await asyncio.wait_for(sleeper.ticks.get(), 5)
    sleeper.release.set()
    await asyncio.wait_for(sleeper.ticks.get(), 5)
    await refresher.stop()
    assert source.calls >= 2
    assert store.enabled(FIRM_FILES, "s") is False
    assert "not-a-real-secret" not in caplog.text


def worker(s: Settings, **kw) -> Worker:
    return Worker(s, MagicMock(), MagicMock(), MagicMock(), backoff_base=0, **kw)


def test_the_worker_polls_only_when_configured_and_only_its_own_store():
    assert worker(Settings()).flag_refresher is None
    assert worker(settings(), flags=FlagStore()).flag_refresher is None  # a given client: not ours
    configured = worker(settings(flags_enabled=FIRM_FILES))
    assert configured.flag_refresher is not None
    assert configured.flags.enabled(FIRM_FILES, "s") is True  # the environment list still applies
