"""Integration fixtures against the real local PostgreSQL, S3 and NATS (see ``tests/infra.py``).

The fixtures are those of ``tests/service``: unique schema, key prefix, streams and subjects per
test, removed afterwards."""

from __future__ import annotations

import pytest

from tests.infra import ALL, unreachable
from tests.service.conftest import (  # noqa: F401  (fixtures)
    client,
    comps,
    other_key,
    rsa_key,
    sample,
    sample_sb,
    settings,
    token,
    worker,
)


def pytest_collection_modifyitems(items):
    for item in items:
        if "tests/integration/" in item.nodeid.replace("\\", "/"):
            item.add_marker(pytest.mark.infra)


@pytest.fixture(autouse=True)
def _require_infra(request):
    if reason := unreachable(tuple(getattr(request.module, "NEEDS", ALL))):
        pytest.skip(reason)
