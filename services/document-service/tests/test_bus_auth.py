"""P06a: document-service connects to NATS as its own user, with its own reply inbox."""

import os
import uuid

import nats
import pytest

from docscan.clients.bus import Bus, connect_options
from docscan.config import Settings


def test_user_password_and_inbox(monkeypatch):
    monkeypatch.setenv("NATS_USER", "document-service")
    monkeypatch.setenv("NATS_PASSWORD", "fake-pass")
    options = connect_options(Settings())
    assert options["user"] == "document-service"
    assert options["password"] == "fake-pass"
    assert options["inbox_prefix"] == "_INBOX.document-service"


def test_anonymous_without_a_user(monkeypatch):
    monkeypatch.delenv("NATS_USER", raising=False)
    options = connect_options(Settings())
    assert "user" not in options
    assert "inbox_prefix" not in options
    assert options["max_reconnect_attempts"] == -1


def test_password_not_in_repr(monkeypatch):
    monkeypatch.setenv("NATS_PASSWORD", "fake-pass")
    assert "fake-pass" not in repr(Settings())


# The probes below run only against the throwaway NATS of `pnpm vm vm-nats-auth-check.sh start`
# (infra/nats/nats.conf: development passwords `dev-nats-<user>`, anonymous clients are the
# unrestricted user `dev`): `NATS_AUTH_CHECK_URL=nats://localhost:14222 uv run pytest
# tests/test_bus_auth.py`. Runbook 5.5.
CHECK_URL = os.environ.get("NATS_AUTH_CHECK_URL", "")
needs_server = pytest.mark.skipif(not CHECK_URL, reason="needs NATS_AUTH_CHECK_URL")


def _as_document_service(monkeypatch) -> Settings:
    monkeypatch.setenv("NATS_URL", CHECK_URL)
    monkeypatch.setenv("NATS_USER", "document-service")
    monkeypatch.setenv("NATS_PASSWORD", "dev-nats-document-service")
    return Settings()


@needs_server
async def test_probe_own_streams_and_erasure_consumer(monkeypatch):
    settings = _as_document_service(monkeypatch)
    dev = await nats.connect(CHECK_URL)
    bus = Bus(settings)
    try:
        await bus.connect()  # DOCUMENT, AUDIT and SEARCH: STREAM.INFO / CREATE allowed
        await bus.ensure_stream(
            settings.identity_stream, settings.identity_stream_subjects.split(",")
        )
        tag = uuid.uuid4().hex
        sub = await bus.pull_consumer(
            settings.identity_stream, "user.deleted", f"{settings.consumer_prefix}-user-deleted"
        )
        await dev.jetstream().publish("user.deleted", b"{}", headers={"Nats-Msg-Id": tag})
        msgs = await sub.fetch(10, timeout=5)
        assert msgs
        for m in msgs:
            await m.ack()
        await bus.publish("document.deleted", {"documentId": tag}, msg_id=tag)
    finally:
        await bus.close()
        await dev.drain()


@needs_server
async def test_probe_firm_access_consumers(monkeypatch):
    """AX11: the worker's two durables with the wildcard filters docscan.firm.consumer creates."""
    settings = _as_document_service(monkeypatch)
    members, practice = settings.members_subject_prefix, settings.practice_subject_prefix
    bus = Bus(settings)
    try:
        await bus.connect()
        await bus.ensure_stream(
            settings.members_stream, [f"{members}.firm.>", f"{members}.member.>"]
        )
        await bus.ensure_stream(settings.practice_stream, [f"{practice}.>"])
        prefix = settings.consumer_prefix
        await bus.pull_consumer(
            settings.members_stream, f"{members}.member.>", f"{prefix}-firm-members"
        )
        await bus.pull_consumer(
            settings.practice_stream, f"{practice}.>", f"{prefix}-firm-practice"
        )
    finally:
        await bus.close()


@needs_server
async def test_probe_refuses_another_services_stream_and_durable(monkeypatch):
    bus = Bus(_as_document_service(monkeypatch))
    try:
        await bus.connect()
        # a refused request gets no answer: the client times out
        with pytest.raises(nats.errors.Error):
            await bus.nc.request("$JS.API.STREAM.INFO.BILLING", b"", timeout=2)
        with pytest.raises(nats.errors.Error):
            await bus.nc.request(
                "$JS.API.CONSUMER.INFO.IDENTITY.filing-user-deleted", b"", timeout=2
            )
    finally:
        await bus.close()
