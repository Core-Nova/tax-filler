"""OP01: error reports to GlitchTip (docscan.errortracking). Off without a DSN, one report per
unexpected error, nothing for handled ones, and nothing personal in what leaves the process.
A fake transport stands in for the network. Every personal-looking value is synthetic."""

from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any, ClassVar
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from docscan import errortracking
from docscan.api.app import Components, create_app
from docscan.config import Settings
from docscan.errortracking import ErrorContext, ErrorTrackingSettings, build_reporter
from docscan.errortracking.scrub import ErrorScrubber, load_patterns
from docscan.errortracking.sender import http_transport, parse_dsn
from docscan.events.worker import Worker
from docscan.flags import ERROR_REPORTING, FlagStore
from docscan.schemas.problems import ProblemError

REPO = Path(__file__).resolve().parents[3]
EMAIL = "synthetic.person@example.test"
DISK_FULL = f"disk full for {EMAIL}"
DSN = "https://synthetickey@errors.example.test/7"
EGN = "7505169263"  # test-quality: synthetic a made-up number in the EGN shape, not a real person
IBAN = "BG80BNBG96611020345678"  # test-quality: synthetic the public documentation IBAN
NAME = "Ivan Synthetic"
FILE = "synthetic-passport-scan.pdf"
SECRET_BODY = "synthetic-request-body-marker"
SECRET_LOCAL = "synthetic-local-variable-marker"


class FakeNetwork:
    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, str], bytes]] = []

    def __call__(self, url: str, headers: dict[str, str], body: bytes, timeout: float) -> bool:
        self.calls.append((url, headers, body))
        return True

    @property
    def events(self) -> list[dict[str, Any]]:
        return [json.loads(body) for _, _, body in self.calls]


def make(
    enabled: bool = True, dsn: str = DSN, max_per_minute: int = 30, clock=lambda: 1000.0
) -> tuple[Any, FakeNetwork]:
    net = FakeNetwork()
    settings = ErrorTrackingSettings(dsn=dsn, environment="test", max_per_minute=max_per_minute)
    return build_reporter(settings, lambda: enabled, net, clock), net


def flush(reporter: Any) -> None:
    reporter._sender.flush()


def boom() -> None:
    secret = SECRET_LOCAL  # a local variable that must never leave
    detail = f"failed for {NAME} {EMAIL} {EGN} {IBAN} {FILE} /srv/uploads/{secret}.pdf"
    raise RuntimeError(detail)


def caught() -> RuntimeError:
    try:
        boom()
    except RuntimeError as e:
        return e
    raise AssertionError


@pytest.fixture(autouse=True)
def _restore_reporter():
    yield
    errortracking.install(errortracking.NO_REPORTER)


# ---------------------------------------------------------------- off by default
def test_without_a_dsn_there_is_no_reporter_and_no_network():
    reporter, net = make(dsn="")
    assert reporter is errortracking.NO_REPORTER
    reporter.report(caught(), ErrorContext(kind="job"))
    assert net.calls == []


def test_a_malformed_dsn_means_no_reporter():
    for bad in ("not a url", "https://errors.example.test/7", "ftp://k@h/7", "https://k@h/x"):
        reporter, _ = make(dsn=bad)
        assert reporter is errortracking.NO_REPORTER, bad


def test_settings_read_the_shared_variable_names_and_never_print_the_dsn():
    s = ErrorTrackingSettings.from_env(
        {
            "ERROR_TRACKING_DSN": DSN,
            "ERROR_TRACKING_ENVIRONMENT": "staging",
            "TAXFILLER_COMMIT": "abc",
        }
    )
    assert (s.dsn, s.environment, s.release, s.max_per_minute) == (DSN, "staging", "abc", 30)
    assert "synthetickey" not in repr(s)
    assert ErrorTrackingSettings.from_env({}).dsn == ""


def test_the_flag_gates_every_report():
    state = {"on": False}
    net = FakeNetwork()
    reporter = build_reporter(ErrorTrackingSettings(dsn=DSN), lambda: state["on"], net)
    reporter.report(caught(), ErrorContext(kind="job"))
    state["on"] = True
    reporter.report(caught(), ErrorContext(kind="job"))
    flush(reporter)
    assert len(net.calls) == 1


def test_the_flag_is_registered_and_off_by_default():
    store = FlagStore()
    assert store.enabled(ERROR_REPORTING, None) is False
    store.enable([ERROR_REPORTING])
    assert store.enabled(ERROR_REPORTING, None) is True


def test_a_rate_cap_drops_the_rest_and_a_new_minute_starts_again():
    now = {"t": 1000.0}
    reporter, net = make(max_per_minute=2, clock=lambda: now["t"])
    for _ in range(5):
        reporter.report(caught(), ErrorContext(kind="job"))
    now["t"] += 61
    reporter.report(caught(), ErrorContext(kind="job"))
    flush(reporter)
    assert len(net.calls) == 3


def _broken_transport(*_: object) -> bool:
    raise OSError


def test_a_failing_transport_or_a_full_queue_never_raises():
    reporter = build_reporter(ErrorTrackingSettings(dsn=DSN), lambda: True, _broken_transport)
    reporter.report(caught(), ErrorContext(kind="job"))
    flush(reporter)


def test_the_store_call_goes_only_to_the_dsn_host():
    reporter, net = make()
    reporter.report(caught(), ErrorContext(kind="job"))
    flush(reporter)
    url, headers, _ = net.calls[0]
    assert url == "https://errors.example.test/api/7/store/"
    assert "sentry_key=synthetickey" in headers["x-sentry-auth"]
    dsn = parse_dsn("http://k@glitchtip.glitchtip.svc:8000/base/12")
    assert dsn is not None
    assert dsn.store_url == "http://glitchtip.glitchtip.svc:8000/base/api/12/store/"


# ---------------------------------------------------------------- scrubbing
def test_the_event_carries_nothing_personal_and_no_locals():
    reporter, net = make()
    reporter.report(
        caught(),
        ErrorContext(
            kind="request",
            route="/v1/files/{file_id}",
            method="GET",
            request_id="req-1",
            extra={"count": 3, "who": f"{NAME} {EMAIL}", "nested": {"a": EGN}, "items": [EGN]},
        ),
    )
    flush(reporter)
    raw = net.calls[0][2].decode("utf-8")
    for leaked in (
        EGN,
        EMAIL,
        IBAN,
        NAME,
        "Synthetic",
        FILE,
        "passport",
        SECRET_LOCAL,
        "/srv/uploads",
    ):
        assert leaked not in raw, leaked
    event = json.loads(raw)
    assert set(event) == {
        "event_id", "timestamp", "platform", "level", "logger", "environment", "release",
        "tags", "exception", "extra", "sdk",
    }  # fmt: skip
    assert event["tags"] == {
        "service": "document-service", "kind": "request", "route": "/v1/files/{file_id}",
        "method": "GET", "request_id": "req-1",
    }  # fmt: skip
    assert event["extra"]["count"] == 3
    assert "nested" not in event["extra"]
    assert "items" not in event["extra"]
    frame = event["exception"]["values"][-1]["stacktrace"]["frames"][-1]
    assert set(frame) == {"filename", "function", "lineno", "in_app"}  # no vars, no source line
    assert frame["function"] == "boom"
    assert event["exception"]["values"][-1]["type"] == "RuntimeError"
    for key in ("request", "user", "contexts", "breadcrumbs", "server_name", "modules"):
        assert key not in event


def _raise_inner() -> None:
    detail = f"inner {EMAIL}"
    raise ValueError(detail)


def _chained() -> None:
    try:
        _raise_inner()
    except ValueError as inner:
        raise RuntimeError("outer") from inner


def test_the_cause_chain_is_kept_root_first_and_scrubbed():
    try:
        _chained()
    except RuntimeError as e:
        error = e
    reporter, net = make()
    reporter.report(error, ErrorContext(kind="job", job="scan"))
    flush(reporter)
    values = net.events[0]["exception"]["values"]
    assert [v["type"] for v in values] == ["ValueError", "RuntimeError"]
    assert EMAIL not in json.dumps(net.events[0])
    assert net.events[0]["tags"]["job"] == "scan"


def test_the_scrubber_masks_with_the_log_pipeline_patterns_and_its_own_rules():
    scrubber = ErrorScrubber(load_patterns())
    out = scrubber.text(
        f"{EGN} {IBAN} {EMAIL} Bearer abcdefghijkl1234 {NAME} заявление 123456789 {FILE}"
    )
    for leaked in (
        EGN,
        IBAN,
        EMAIL,
        "abcdefghijkl1234",
        "Ivan",
        "заявление",
        "123456789",
        "passport",
    ):
        assert leaked not in out
    for mask in (
        "[personal-number]",
        "[iban]",
        "[email]",
        "[token]",
        "[name]",
        "[text]",
        "[number]",
    ):
        assert mask in out, mask
    assert scrubber.text("x" * 900).endswith("...")
    assert scrubber.text("connection reset by peer") == "connection reset by peer"


def test_an_unscrubbable_event_is_dropped():
    scrubber = ErrorScrubber(load_patterns())
    assert scrubber.event({"tags": {}}) is None  # malformed: dropped, not raised
    assert scrubber.leaks(f"x {EMAIL} y")


def test_the_shipped_patterns_are_the_log_pipelines_file():
    shipped = Path(errortracking.__file__).with_name("log-patterns.json")
    source = REPO / "deploy/platform/monitoring/log-patterns.json"
    assert json.loads(shipped.read_text("utf-8")) == json.loads(source.read_text("utf-8"))


def test_unusable_patterns_turn_reporting_off(tmp_path):
    empty = tmp_path / "p.json"
    empty.write_text('{"patterns": []}', encoding="utf-8")
    settings = ErrorTrackingSettings(dsn=DSN, patterns_path=str(empty))
    assert build_reporter(settings, lambda: True, FakeNetwork()) is errortracking.NO_REPORTER


# ---------------------------------------------------------------- the API
async def _boom_route(item: str) -> None:
    detail = f"failed for {EMAIL}"
    raise RuntimeError(detail)


async def _problem_route() -> None:
    raise ProblemError(409, "conflict", "Handled")


async def _body_route(payload: dict[str, int]) -> None:
    return None


async def _boom_body_route(payload: dict[str, str]) -> None:
    raise RuntimeError("failed")


def _api(reporter: Any) -> TestClient:
    errortracking.install(reporter)
    app: FastAPI = create_app(Components(*([MagicMock()] * 6)))
    app.add_api_route("/test-boom/{item}", _boom_route)
    app.add_api_route("/test-problem", _problem_route)
    app.add_api_route("/test-body", _body_route, methods=["POST"])
    app.add_api_route("/test-boom-body", _boom_body_route, methods=["POST"])
    return TestClient(app, raise_server_exceptions=False)


def test_an_unexpected_api_error_is_reported_once_with_the_route_template_only():
    reporter, net = make()
    client = _api(reporter)
    res = client.get(
        f"/test-boom/{EGN}?email={EMAIL}", headers={"authorization": "Bearer synthetic-token-value"}
    )
    flush(reporter)
    assert res.status_code == 500
    assert len(net.calls) == 1
    raw = net.calls[0][2].decode("utf-8")
    event = json.loads(raw)
    assert event["tags"]["route"] == "/test-boom/{item}"
    assert event["tags"]["method"] == "GET"
    for leaked in (EGN, EMAIL, "synthetic-token-value", "authorization", "email="):
        assert leaked not in raw


def test_handled_api_errors_are_not_reported():
    reporter, net = make()
    client = _api(reporter)
    assert client.get("/test-problem").status_code == 409
    assert (
        client.post("/test-body", json={"a": "not a number", "who": SECRET_BODY}).status_code == 400
    )
    assert client.get("/no-such-route").status_code == 404
    flush(reporter)
    assert net.calls == []


def test_a_request_body_never_leaves_with_an_unexpected_error():
    reporter, net = make()
    client = _api(reporter)

    client.post("/test-boom-body", json={"note": SECRET_BODY}, headers={"x-secret": SECRET_BODY})
    flush(reporter)
    assert len(net.calls) == 1
    assert SECRET_BODY not in net.calls[0][2].decode("utf-8")


# ---------------------------------------------------------------- the worker
class _Msg:
    subject = "document.scan.requested.BG"
    data = json.dumps({"documentId": "synthetic-doc-1"}).encode()

    def __init__(self, deliveries: int = 1) -> None:
        self.metadata = MagicMock(num_delivered=deliveries)
        self.acks: list[str] = []

    async def ack(self) -> None:
        self.acks.append("ack")

    async def nak(self, delay: float = 0) -> None:
        self.acks.append("nak")

    async def term(self) -> None:
        self.acks.append("term")

    async def in_progress(self) -> None:
        return None


class _ScriptedWorker(Worker):
    """The scan step is scripted: it raises ``outcome`` or succeeds."""

    outcome: Exception | None = None

    async def process(self, doc_id: str, deliveries: int) -> None:
        if self.outcome is not None:
            raise self.outcome


def _worker(outcome: Exception | None) -> Worker:
    worker = _ScriptedWorker(Settings(), MagicMock(), MagicMock(), MagicMock(), backoff_base=0)
    worker.outcome = outcome
    return worker


async def test_an_unexpected_worker_failure_is_reported_once_per_attempt():
    reporter, net = make()
    errortracking.install(reporter)
    worker = _worker(RuntimeError(DISK_FULL))
    msg = _Msg()
    await worker.handle_scan(msg)
    flush(reporter)
    assert msg.acks == ["nak"]
    assert len(net.calls) == 1
    event = net.events[0]
    assert event["tags"]["kind"] == "job"
    assert event["tags"]["job"] == "scan"
    assert event["extra"] == {"deliveries": 1}
    assert EMAIL not in net.calls[0][2].decode("utf-8")


async def test_a_malformed_or_successful_job_reports_nothing():
    reporter, net = make()
    errortracking.install(reporter)
    ok = _Msg()
    await _worker(None).handle_scan(ok)
    bad = _Msg()
    bad.data = b"not json"
    await _worker(None).handle_scan(bad)
    flush(reporter)
    assert ok.acks == ["ack"]
    assert bad.acks == ["term"]
    assert net.calls == []


# ---------------------------------------------------------------- the real transport, on loopback
class _Store(BaseHTTPRequestHandler):
    seen: ClassVar[list[tuple[str, str, bytes]]] = []

    def do_POST(self) -> None:
        body = self.rfile.read(int(self.headers["content-length"]))
        self.seen.append((self.path, self.headers["x-sentry-auth"], body))
        if self.path.startswith("/redirect"):
            self.send_response(307)
            self.send_header("location", "http://127.0.0.1:1/elsewhere")
        else:
            self.send_response(200)
        self.send_header("content-length", "0")
        self.end_headers()

    def log_message(self, *_: object) -> None:
        return None


def test_the_real_transport_posts_once_and_follows_no_redirect():
    server = HTTPServer(("127.0.0.1", 0), _Store)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        base = f"http://127.0.0.1:{server.server_port}"
        assert http_transport(f"{base}/api/7/store/", {"x-sentry-auth": "k"}, b"{}", 2.0) is True
        assert http_transport(f"{base}/redirect/", {"x-sentry-auth": "k"}, b"{}", 2.0) is False
        assert http_transport("http://127.0.0.1:1/api/7/store/", {}, b"{}", 0.5) is False
    finally:
        server.shutdown()
    assert [path for path, _, _ in _Store.seen] == ["/api/7/store/", "/redirect/"]
