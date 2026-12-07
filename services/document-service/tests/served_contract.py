"""AX03: what the service serves (FastAPI `app.openapi()`) against its contract file.

The same comparison as libs/testing ServedContract.kt for the Kotlin services:
operations (method and path, parameter names ignored, actuator paths skipped),
query parameter names, whether a request body is taken, and the top-level
property names of the JSON request and of the first 2xx JSON response.
Free-form objects are not compared.
"""

import re
from typing import Any

METHODS = ("get", "put", "post", "delete", "patch")
PATH_PARAM = re.compile(r"\{[^}]+\}")


class Spec:
    def __init__(self, root: dict[str, Any]) -> None:
        self.root = root

    def operations(self) -> dict[str, tuple[dict, dict]]:
        found: dict[str, tuple[dict, dict]] = {}
        for path, item in self.root.get("paths", {}).items():
            if path.startswith("/actuator"):
                continue
            for method in (m for m in METHODS if m in item):
                found[f"{method.upper()} {PATH_PARAM.sub('{}', path)}"] = (item, item[method])
        return found

    def resolve(self, node: Any) -> Any:
        ref = node.get("$ref", "") if isinstance(node, dict) else ""
        if not ref.startswith("#/"):
            return node
        at: Any = self.root
        for part in ref[2:].split("/"):
            at = at.get(part, {})
        return at

    def query_names(self, item: dict, op: dict) -> set[str]:
        params = [self.resolve(p) for p in item.get("parameters", []) + op.get("parameters", [])]
        return {p.get("name") for p in params if p.get("in") == "query"}

    @staticmethod
    def json_schema(content: dict) -> Any:
        for media, body in content.items():
            if "json" in media or media == "*/*":
                return body.get("schema")
        return None

    def property_names(self, schema: Any) -> set[str] | None:
        if schema is None:
            return None
        resolved = self.resolve(schema)
        if "items" in resolved:
            return self.property_names(resolved["items"])
        names = set(resolved.get("properties", {}))
        for part in resolved.get("allOf", []):
            names |= self.property_names(part) or set()
        return names or None

    def success_schema(self, op: dict) -> Any:
        for code in sorted(c for c in op.get("responses", {}) if c.startswith("2")):
            schema = self.json_schema(self.resolve(op["responses"][code]).get("content", {}))
            if schema is not None:
                return schema
        return None

    def request_schema(self, op: dict) -> Any:
        return self.json_schema(self.resolve(op.get("requestBody", {})).get("content", {}))


def _names(where: str, served: set[str] | None, contract: set[str] | None) -> list[str]:
    if served is None or contract is None:
        return []
    return [
        f"{where}: `{n}` is served but not in the contract" for n in sorted(served - contract)
    ] + [f"{where}: `{n}` is in the contract but not served" for n in sorted(contract - served)]


def _operation(
    key: str, served: Spec, s_op: tuple[dict, dict], contract: Spec, c_op: tuple[dict, dict]
) -> list[str]:
    problems = _names(f"{key} query", served.query_names(*s_op), contract.query_names(*c_op))
    if ("requestBody" in s_op[1]) != ("requestBody" in c_op[1]):
        problems.append(f"{key}: request body differs (served: {'requestBody' in s_op[1]})")
    problems += _names(
        f"{key} request",
        served.property_names(served.request_schema(s_op[1])),
        contract.property_names(contract.request_schema(c_op[1])),
    )
    problems += _names(
        f"{key} response",
        served.property_names(served.success_schema(s_op[1])),
        contract.property_names(contract.success_schema(c_op[1])),
    )
    return problems


def problems(
    served_doc: dict, contract_doc: dict, ignore: frozenset[str] = frozenset()
) -> list[str]:
    served, contract = Spec(served_doc), Spec(contract_doc)
    s_ops, c_ops = served.operations(), contract.operations()
    found = [f"{k}: served but not in the contract" for k in s_ops.keys() - c_ops.keys()]
    found += [f"{k}: in the contract but not served" for k in c_ops.keys() - s_ops.keys()]
    for key in s_ops.keys() & c_ops.keys():
        found += _operation(key, served, s_ops[key], contract, c_ops[key])
    return sorted(p for p in found if not any(p.startswith(i) for i in ignore))
