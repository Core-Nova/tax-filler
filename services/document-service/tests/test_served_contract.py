"""AX03: the API document-service serves matches contracts/openapi/document.yaml."""

from pathlib import Path
from unittest.mock import MagicMock

import yaml

from docscan.api.app import Components, create_app
from tests.served_contract import problems

CONTRACT = Path(__file__).resolve().parents[3] / "contracts" / "openapi" / "document.yaml"


def _served() -> dict:
    return create_app(Components(*([MagicMock()] * 6))).openapi()


# CY01: `country` is in the contract first (optional, absent means BG); the service
# serves it from CY14. Only "in the contract but not served" is tolerated, for this name.
CONTRACT_FIRST = ("`country` is in the contract but not served",)


def test_the_served_api_matches_the_contract_file():
    contract = yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))
    found = problems(_served(), contract)
    assert [p for p in found if not p.endswith(CONTRACT_FIRST)] == []


def test_the_comparison_reports_a_missing_operation_and_a_renamed_property():
    contract = {
        "paths": {
            "/v1/x/{id}": {
                "get": {
                    "responses": {
                        "200": {
                            "content": {"application/json": {"schema": {"properties": {"a": {}}}}}
                        }
                    }
                }
            },
            "/v1/y": {"post": {}},
        }
    }
    served = {
        "paths": {
            "/v1/x/{xId}": {
                "get": {
                    "responses": {
                        "200": {
                            "content": {"application/json": {"schema": {"properties": {"b": {}}}}}
                        }
                    }
                }
            }
        }
    }
    assert problems(served, contract) == [
        "GET /v1/x/{} response: `a` is in the contract but not served",
        "GET /v1/x/{} response: `b` is served but not in the contract",
        "POST /v1/y: in the contract but not served",
    ]
