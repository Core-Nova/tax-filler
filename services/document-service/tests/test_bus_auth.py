"""P06a: document-service connects to NATS as its own user, with its own reply inbox."""

from docscan.clients.bus import connect_options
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
    assert "user" not in options and "inbox_prefix" not in options
    assert options["max_reconnect_attempts"] == -1


def test_password_not_in_repr(monkeypatch):
    monkeypatch.setenv("NATS_PASSWORD", "fake-pass")
    assert "fake-pass" not in repr(Settings())
