"""Environment reads live in docscan.config; the contract's upload size bound is the service's."""

import re
from pathlib import Path

import yaml

from docscan import config
from docscan.config import Settings

SRC = Path(__file__).resolve().parents[1] / "src" / "docscan"
CONTRACT = Path(__file__).resolve().parents[3] / "contracts" / "openapi" / "document.yaml"
ENV_READ = re.compile(r"os\.environ|os\.getenv")
# Reads that are not configuration of this service, and why:
ALLOWED = {
    "config.py",  # the place
    "errortracking/settings.py",  # the error reporter's own settings module, env injectable
    "pipeline/ocr.py",  # copies the environment for the tesseract subprocess
    "pipeline/sandbox_child.py",  # sets TMPDIR-style variables in the scan child
    "pipeline/upload_check.py",  # sets the OpenCV pixel limit for this process
    # The pipeline may not import docscan.config (import-linter contract "pipeline is independent of
    # the layers"), so these still read SCAN_COUNTRY, DOCSCAN_PACKS, TESSERACT_CMD and TESSDATA_DIR
    # themselves; moving them waits for the owner's decision (injection or an exception).
    "pipeline/adapters.py",
    "pipeline/packs.py",
}


def test_no_module_reads_the_environment_outside_config():
    offenders = [
        rel
        for p in SRC.rglob("*.py")
        if (rel := p.relative_to(SRC).as_posix()) not in ALLOWED
        and ENV_READ.search(p.read_text("utf-8"))
    ]
    assert offenders == []


def test_build_env_returns_only_the_variables_that_are_set(monkeypatch):
    for name in config.BUILD_ENV_NAMES:
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("TAXFILLER_COMMIT", "abc")
    assert config.build_env() == {"TAXFILLER_COMMIT": "abc"}


def test_create_document_size_bound_is_the_services_default_limit(monkeypatch):
    monkeypatch.delenv("UPLOAD_MAX_BYTES", raising=False)
    size = yaml.safe_load(CONTRACT.read_text("utf-8"))["components"]["schemas"]["CreateDocument"][
        "properties"
    ]["size"]
    assert size["minimum"] == 1
    assert size["maximum"] == Settings().max_bytes == 20 * config.MB
