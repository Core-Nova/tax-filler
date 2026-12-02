"""``GET /version`` answers without a token with the build's identity (PV22)."""

from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from docscan.api.app import Components, create_app
from docscan.api.version import build_info


def test_defaults_when_nothing_is_set():
    assert build_info({}) == {
        "service": "document-service",
        "version": "dev",
        "commit": "unknown",
        "builtAt": "unknown",
    }


def test_values_come_from_the_environment():
    info = build_info(
        {
            "TAXFILLER_VERSION": "1.4.0",
            "TAXFILLER_COMMIT": "abc1234",
            "TAXFILLER_BUILT_AT": "2026-12-01T10:00:00Z",
        }
    )
    assert info["version"] == "1.4.0"
    assert info["commit"] == "abc1234"
    assert info["builtAt"] == "2026-12-01T10:00:00Z"


def test_the_app_serves_it_without_a_token(monkeypatch):
    monkeypatch.setenv("TAXFILLER_VERSION", "2.0.0")
    # components are not touched by this route; the app is built without the lifespan
    app = create_app(Components(*([MagicMock()] * 6)))
    res = TestClient(app).get("/version")
    assert res.status_code == 200
    assert res.json()["service"] == "document-service"
    assert res.json()["version"] == "2.0.0"
