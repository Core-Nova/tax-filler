"""CY14: scan jobs go to the subject of their country; the worker's queue-depth metric."""

import asyncio

import pytest

from docscan.config import Settings
from docscan.events import metrics
from docscan.schemas.events import current, stamp


async def three() -> int:
    return 3


async def nats_down() -> int:
    raise ConnectionError("nats down")


def test_the_subject_names_the_country(monkeypatch):
    monkeypatch.setenv("SCAN_COUNTRY", "de")
    s = Settings()
    assert s.scan_country == "DE"
    assert s.scan_subject == "document.scan.requested.DE"
    assert s.scan_subject_for("bg") == "document.scan.requested.BG"
    assert s.legacy_scan_subject == "document.scan"


def test_the_default_country_is_bg(monkeypatch):
    monkeypatch.delenv("SCAN_COUNTRY", raising=False)
    assert Settings().scan_subject == "document.scan.requested.BG"


def test_a_country_subject_has_the_version_of_its_channel():
    assert current("document.scan.requested.BG") == current("document.scan.requested.DE") == 1
    assert stamp("document.scan.requested.BG", {"documentId": "d"})["schemaVersion"] == 1
    assert current("document.scan.requested.{country}") == 1


def test_legacy_consumer_can_be_switched_off(monkeypatch):
    monkeypatch.setenv("SCAN_LEGACY_SUBJECT", "false")
    assert Settings().scan_legacy_subject is False
    monkeypatch.delenv("SCAN_LEGACY_SUBJECT")
    assert Settings().scan_legacy_subject is True


def test_metrics_text_is_prometheus_format():
    text = metrics.render("BG", 7)
    assert "# TYPE docscan_scan_pending gauge" in text
    assert 'docscan_scan_pending{country="BG"} 7\n' in text


@pytest.mark.parametrize(
    ("line", "status"),
    [
        ("GET /metrics HTTP/1.1", b"200 OK"),
        ("GET /metrics?x=1 HTTP/1.1", b"200 OK"),
        ("GET / HTTP/1.1", b"404"),
        ("POST /metrics HTTP/1.1", b"404"),
        ("", b"404"),
    ],
)
def test_metrics_endpoint_answers(line, status):
    out = asyncio.run(metrics.answer(line, "BG", three))
    assert status in out.split(b"\r\n")[0]
    if status == b"200 OK":
        assert b'docscan_scan_pending{country="BG"} 3' in out


def test_metrics_endpoint_is_503_when_the_queue_cannot_be_read():
    out = asyncio.run(metrics.answer("GET /metrics HTTP/1.1", "BG", nats_down))
    assert b"503" in out.split(b"\r\n")[0]
    assert b"docscan_scan_pending" not in out


async def fetch_metrics() -> bytes:
    srv = metrics.MetricsServer(Settings(), three)
    server = await asyncio.start_server(srv.handle, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    async with server:
        reader, writer = await asyncio.open_connection("127.0.0.1", port)
        writer.write(b"GET /metrics HTTP/1.1\r\nHost: x\r\n\r\n")
        await writer.drain()
        data = await reader.read()
        writer.close()
    return data


def test_the_endpoint_serves_over_a_socket():
    assert b'docscan_scan_pending{country="BG"} 3' in asyncio.run(fetch_metrics())


def test_stopped_scans_are_counted_by_cause_without_anything_else():
    before = metrics.stopped_counts().get("timeout", 0)
    metrics.record_stop("timeout")
    assert metrics.stopped_counts()["timeout"] == before + 1
    text = metrics.render("BG", 0)
    assert "# TYPE docscan_scan_stopped_total counter" in text
    assert f'docscan_scan_stopped_total{{country="BG",cause="timeout"}} {before + 1}\n' in text
