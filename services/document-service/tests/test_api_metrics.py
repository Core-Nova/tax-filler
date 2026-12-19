"""``GET /metrics`` of the API (OP01): route templates only, guarded labels, never in the way of a
request, and on no public route."""

import re
from pathlib import Path
from unittest.mock import MagicMock

import pytest
import yaml
from fastapi import FastAPI
from fastapi.testclient import TestClient

from docscan.api import metrics as m
from docscan.api.app import Components, create_app

# synthetic values only
UUID = "0b9d6c0e-1111-4222-8333-444455556666"
EMAIL = "someone.synthetic@example.test"
REPO = Path(__file__).resolve().parents[3]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(m, "metrics", m.RequestMetrics())
    app = create_app(Components(*([MagicMock()] * 6)))
    return TestClient(app, raise_server_exceptions=False)


def test_the_guard_redacts_what_looks_personal():
    assert m.looks_personal(EMAIL)
    assert m.looks_personal(UUID)
    assert m.looks_personal("1234567")
    assert not m.looks_personal("12345")
    assert m.guard_value(EMAIL) == m.REDACTED
    assert m.guard_value(UUID) == m.REDACTED
    assert m.guard_value("123456") == m.REDACTED
    assert m.guard_value("document-service") == "document-service"


def test_route_labels_keep_templates_and_fixed_words_only():
    assert m.route_label("/v1/files/{file_id}/versions") == "/v1/files/{file_id}/versions"
    assert m.route_label("/v1/files/{rest:path}") == "/v1/files/{rest:path}"
    assert m.route_label(f"/v1/files/{UUID}") == "/v1/files/{}"
    assert m.route_label(f"/v1/users/{EMAIL}") == "/v1/users/{}"
    assert m.route_label(None) == m.NOT_FOUND
    assert m.route_label("") == m.NOT_FOUND
    assert m.route_label("no slash") == m.UNKNOWN
    assert m.method_label("get") == "GET"
    assert m.method_label("PROPFIND") == "OTHER"
    assert m.status_label(404) == "404"
    assert m.status_label(0) == m.UNKNOWN


def test_scrape_is_prometheus_text_with_the_template_and_the_buckets(client):
    assert client.get("/health/live").status_code in (200, 503)
    res = client.get("/metrics")  # no token
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/plain")
    text = res.text
    assert "# TYPE http_server_requests_seconds histogram" in text
    assert 'uri="/health/live"' in text
    for bound in ("0.05", "0.1", "0.25", "0.5", "1", "1.5", "2.5", "5"):
        assert f'le="{bound}"' in text
    assert 'le="+Inf"' in text
    for line in text.splitlines():
        if line and not line.startswith("#"):
            name, _, value = line.rpartition(" ")
            assert name
            assert float(value) >= 0


def test_a_path_with_an_id_is_recorded_under_its_template_and_the_id_never_shows(client):
    client.get(f"/v1/files/{UUID}?owner={EMAIL}", headers={"X-Request-Id": f"req-{UUID}"})
    client.get(f"/nothing/{UUID}/{EMAIL}")
    client.request("PROPFIND", f"/{UUID}")
    text = client.get("/metrics").text
    assert 'uri="/v1/files/{file_id}",status="401"' in text
    assert 'uri="NOT_FOUND"' in text
    assert 'method="OTHER"' in text
    assert UUID not in text
    assert EMAIL not in text


def test_scrapes_are_not_counted(client):
    client.get("/metrics")
    assert 'uri="/metrics"' not in client.get("/metrics").text


async def _ok() -> dict[str, bool]:
    return {"ok": True}


class _FailureError(Exception):
    pass


async def _boom(item: str) -> None:
    raise _FailureError(item)


def _app(recorder: m.RequestMetrics, path: str, handler) -> FastAPI:
    app = FastAPI()
    app.add_middleware(m.MetricsMiddleware, recorder=recorder)
    app.add_api_route(path, handler)
    return app


class _Broken(m.RequestMetrics):
    def observe(self, *args, **kwargs):
        raise _FailureError


def test_a_failing_recorder_never_breaks_a_request():
    app = _app(_Broken(), "/ok", _ok)
    assert TestClient(app).get("/ok").json() == {"ok": True}


def test_an_error_inside_the_app_is_recorded_as_500():
    recorder = m.RequestMetrics()
    app = _app(recorder, "/boom/{item}", _boom)
    TestClient(app, raise_server_exceptions=False).get(f"/boom/{UUID}")
    text = recorder.render()
    assert 'uri="/boom/{item}",status="500"' in text
    assert UUID not in text


def _matches(path: str, target: str) -> bool:
    """Kong: a path starting with ``~`` is a regex anchored at the start (PCRE named groups)."""
    if path.startswith("~"):
        return re.match(path[1:].replace("(?<", "(?P<"), target) is not None
    return target.startswith(path)


def _ingress_paths(name: str) -> list[dict]:
    text = (REPO / "deploy/k8s/base/apps" / name).read_text("utf-8")
    docs = [d for d in yaml.safe_load_all(text) if d and d.get("kind") == "Ingress"]
    return [p for d in docs for rule in d["spec"]["rules"] for p in rule["http"]["paths"]]


def test_metrics_is_on_no_public_route():
    kong = yaml.safe_load((REPO / "deploy/k8s/base/apps/kong/kong.yml").read_text("utf-8"))
    paths = [p for s in kong["services"] for r in s["routes"] for p in r["paths"]]
    assert len(paths) > 5
    assert not [p for p in paths if _matches(p, "/metrics")]
    for name in ("ingress/ingress.yaml", "ingress/admin-ingress.yaml"):
        for p in _ingress_paths(name):
            if "/metrics".startswith(p["path"]):
                assert p["backend"]["service"]["name"] in ("client", "admin-web")
