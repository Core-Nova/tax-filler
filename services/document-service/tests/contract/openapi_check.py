"""Checks a served response against contracts/openapi/document.yaml (OpenAPI 3.1, so its schemas are
JSON Schema 2020-12 and ``jsonschema`` validates them as they are).

``check_response`` finds the operation by method and path template, requires the status code to be
declared, the media type to be one of the declared ones and, for JSON, the body to satisfy the
declared schema (``$ref`` into ``components`` resolved against the whole document). Problem details
(``application/problem+json``) are checked the same way, so the shape of every error is part of it.
"""

from __future__ import annotations

import json
import re
from functools import cache
from pathlib import Path
from typing import Any

import httpx
import yaml
from jsonschema import Draft202012Validator, FormatChecker

CONTRACT = Path(__file__).resolve().parents[4] / "contracts" / "openapi" / "document.yaml"
METHODS = ("get", "put", "post", "delete", "patch")
PARAM = re.compile(r"\{[^}]+\}")
FORMATS = FormatChecker()


@cache
def spec() -> dict[str, Any]:
    return yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))


def operations() -> list[tuple[str, str]]:
    """Every (METHOD, path template) of the contract except the actuator paths."""
    return [
        (method.upper(), path)
        for path, item in spec()["paths"].items()
        if not path.startswith("/actuator")
        for method in METHODS
        if method in item
    ]


def resolve(node: Any) -> Any:
    """Follows a local ``$ref`` (``#/components/...``) to its target."""
    while isinstance(node, dict) and "$ref" in node:
        target: Any = spec()
        for part in node["$ref"][2:].split("/"):
            target = target[part]
        node = target
    return node


def path_for(template: str, **values: str) -> str:
    """The template with every parameter filled (``{page}.png`` gets ``0``)."""
    return PARAM.sub(lambda m: values.get(m.group(0)[1:-1], FIXED.get(m.group(0), _UUID)), template)


_UUID = "00000000-0000-4000-8000-000000000001"
FIXED = {"{page}": "0", "{number}": "1"}


def response_spec(method: str, template: str, status: int) -> dict[str, Any] | None:
    """The declared response of one operation for ``status``: exact code, ``2XX``, ``default``."""
    declared = spec()["paths"][template][method.lower()].get("responses", {})
    for key in (str(status), f"{status // 100}XX", "default"):
        if key in declared:
            return resolve(declared[key])
    return None


def validator_for(schema: Any) -> Draft202012Validator:
    """A validator whose root also holds ``components``, so ``#/components/...`` refs resolve."""
    root = {**resolve_root(schema), "components": spec()["components"]}
    return Draft202012Validator(root, format_checker=FORMATS)


def resolve_root(schema: Any) -> dict[str, Any]:
    return schema if isinstance(schema, dict) else {}


def check_response(method: str, template: str, response: httpx.Response) -> list[str]:
    """What is wrong with ``response`` against the contract of ``method template``."""
    where = f"{method} {template} -> {response.status_code}"
    declared = response_spec(method, template, response.status_code)
    if declared is None:
        return [f"{where}: status is not declared in the contract"]
    content = declared.get("content", {})
    media = response.headers.get("content-type", "").split(";")[0].strip().lower()
    if not content:
        return [] if not response.content else [f"{where}: body where the contract has none"]
    if media not in {m.lower() for m in content}:
        return [f"{where}: media type {media or 'none'} is not one of {sorted(content)}"]
    schema = content.get(media, {}).get("schema")
    if schema is None or not (media.endswith("json") or "+json" in media):
        return []
    try:
        body = json.loads(response.content)
    except ValueError:
        return [f"{where}: body is not JSON"]
    errors = sorted(validator_for(schema).iter_errors(body), key=lambda e: list(e.path))
    return [f"{where}: {'/'.join(map(str, e.path)) or '(body)'}: {e.message[:200]}" for e in errors]
