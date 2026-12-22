"""Journal import with a per-client account mapping (AF41, flag ``firm.journal_import``, needs
``firm.files`` and ``firm.bookkeeping_bridges``).

- **Account mapping**: per client group (and optionally one entity) a set of ``source -> target``
  rows, replaced as a whole and versioned (``If-Match``). Account codes are opaque: no chart of
  accounts is shipped and no target nomenclature assumed (the NRA SAF-T nomenclature is
  ``[verify]``). Mapping is configuration per client, never code.
- **Import in two steps**: a CSV in ``taxfiller.journal.v1`` is parsed and stored as a
  ``preview`` (counts, total, dates, the accounts without a mapping, the mapping version used);
  nothing is booked until a member confirms it. A confirm is refused while an account is unmapped
  (``mapping_incomplete``) or when the mapping changed since the preview (``mapping_changed``). A
  file already confirmed for the client and entity is refused (``already_imported``). Confirmed
  imports never change; only a preview may be deleted, and an unconfirmed one expires.

Members only: a portal contact gets 404, like the other bridges. Reads are decided as
``client.read`` and writes as ``job.write`` (the firm-file upload's permission) on the client, each
decision recorded (``audit.decision.v1`` with ``firmId`` and ``clientId``); a restricted client is
404. Logs carry ids, counts and status only: never account codes, amounts, document numbers,
EIKs or descriptions. No event is published (no consumer exists).
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from docscan.authz import Deny, Resource
from docscan.config import Settings
from docscan.flags import FIRM_BOOKKEEPING_BRIDGES, FIRM_JOURNAL_IMPORT, FlagClient
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found
from docscan.schemas.records import decode_cursor, encode_cursor, if_match_version

from .access import FileAccess, is_contact
from .journal_csv import LAYOUT, EikCheck, JournalCsvError, JournalFile, parse_journal_csv
from .journal_model import (
    CONFIRMED,
    ImportHead,
    MappingKey,
    decode_line_cursor,
    encode_line_cursor,
    import_view,
    line_view,
    mapping_rows,
    mapping_view,
    targets_of,
)
from .journal_repository import (
    AccountMappingRepository,
    DuplicateImportError,
    JournalImportRepository,
)
from .model import CHANGE_PERMISSION

log = logging.getLogger("docscan.firm.journal")
READ_PERMISSION = "client.read"
WRITE_PERMISSION = CHANGE_PERMISSION  # job.write, as for uploading a firm file
IMPORT_TYPE, MAPPING_TYPE = "journal_import", "account_mapping"
SWEEP_BATCH = 200


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _uuid(value: str) -> uuid.UUID | None:
    try:
        return uuid.UUID(value)
    except ValueError:
        return None


class JournalImportService:
    def __init__(
        self,
        settings: Settings,
        repos: tuple[AccountMappingRepository, JournalImportRepository],
        deps: tuple[FileAccess, FlagClient, EikCheck],
        now: Callable[[], datetime] = _utc_now,
    ):
        self.s, self._now = settings, now
        self.mappings, self.imports = repos
        self.access, self.flags, self.eik_valid = deps

    # gate and decisions ----------------------------------------------------------------------
    def _member_firm(self, principal: Principal) -> str:
        """The caller's firm when ``firm.files``, ``firm.bookkeeping_bridges`` and this flag are on
        for it and the caller is a member; otherwise 404, as if the route were not there."""
        firm = self.access.firm_of(principal)
        flags = (FIRM_BOOKKEEPING_BRIDGES, FIRM_JOURNAL_IMPORT)
        on = all(self.flags.enabled(flag, firm) for flag in flags)
        if not on or is_contact(principal):
            raise not_found("not_found")
        return firm

    def _decide(self, principal: Principal, permission: str, target: tuple[str, str, str]) -> None:
        """A recorded decision on ``target`` (type, id, client); 404 for a restricted client."""
        kind, record_id, client = target
        self.access.require_permission(
            principal, permission, {"type": kind, "id": record_id, "client": client}
        )

    def _key(self, principal: Principal, client: str, entity: str | None) -> MappingKey:
        return MappingKey(self._member_firm(principal), client, entity)

    def _import(self, principal: Principal, import_id: str, permission: str) -> dict[str, Any]:
        """A live import of the caller's firm after the decision on its client; a missing one is
        recorded as not_found and answered 404."""
        firm = self._member_firm(principal)
        parsed = _uuid(import_id)
        row = self.imports.get(firm, parsed, self._now()) if parsed else None
        if row is None:
            resource = Resource(IMPORT_TYPE, import_id, firm=firm)
            self.access.record(principal, permission, resource, Deny("not_found"))
            raise not_found("not_found")
        self._decide(principal, permission, (IMPORT_TYPE, import_id, str(row["client_id"])))
        return dict(row)

    # account mapping ------------------------------------------------------------------------
    def get_mapping(self, principal: Principal, client: str, entity: str | None) -> dict[str, Any]:
        key = self._key(principal, client, entity)
        self._decide(principal, READ_PERMISSION, (MAPPING_TYPE, client, client))
        return mapping_view(key, self.mappings.get(key))

    def put_mapping(
        self, principal: Principal, key_parts: tuple[str, str | None], rows: list[dict[str, Any]],
        if_match: str | None,
    ) -> dict[str, Any]:  # fmt: skip
        """Replaces the rows as a whole. A first mapping needs no ``If-Match``; changing one does
        (428), and a stale one is 409 ``record_changed`` with ``currentVersion``."""
        key = self._key(principal, *key_parts)
        self._decide(principal, WRITE_PERMISSION, (MAPPING_TYPE, key.client, key.client))
        checked = mapping_rows(rows)
        current = self.mappings.get(key)
        version = int(current["version"]) if current else 0
        expected = _expected(if_match, version)
        saved = self.mappings.replace(key, checked, expected, principal.audit_actor)
        if saved is None:
            raise _changed(version)
        log.info("account mapping saved",
                 extra=ctx(clientId=key.client, rows=len(checked), version=saved))  # fmt: skip
        return mapping_view(key, self.mappings.get(key))

    # import: preview ------------------------------------------------------------------------
    def preview(
        self, principal: Principal, key_parts: tuple[str, str | None], data: bytes
    ) -> dict[str, Any]:
        """Parses, checks and stores a preview. 422 ``journal_invalid`` with the problems (row,
        column, code); 409 ``already_imported`` for a file already confirmed here."""
        key = self._key(principal, *key_parts)
        self._decide(principal, WRITE_PERMISSION, (IMPORT_TYPE, "-", key.client))
        parsed = self._parse(key, data)
        if self.imports.confirmed_file(key, parsed.sha256):
            log.info(
                "journal import refused", extra=ctx(clientId=key.client, code="already_imported")
            )
            raise ProblemError(409, "already_imported", "This file is already imported")
        mapping = self.mappings.get(key)
        targets = targets_of(mapping)
        now = self._now()
        head = ImportHead(
            id=uuid.uuid4(), key=key, actor=principal.audit_actor, at=now,
            expires_at=now + timedelta(days=self.s.journal_preview_ttl_days),
            unmapped=[a for a in parsed.source_accounts() if a not in targets],
            mapping_version=int(mapping["version"]) if mapping else None, layout=LAYOUT,
        )  # fmt: skip
        row = self.imports.insert_preview(head, parsed)
        log.info("journal import previewed",
                 extra=ctx(importId=str(head.id), clientId=key.client, lines=len(parsed.lines),
                           unmapped=len(head.unmapped)))  # fmt: skip
        return import_view(row)

    def _parse(self, key: MappingKey, data: bytes) -> JournalFile:
        try:
            return parse_journal_csv(data, self.eik_valid)
        except JournalCsvError as exc:
            log.info("journal import refused",
                     extra=ctx(clientId=key.client, code="journal_invalid",
                               problems=len(exc.issues)))  # fmt: skip
            issues = [{"row": i.row, "column": i.column, "code": i.code} for i in exc.issues]
            raise ProblemError(
                422, "journal_invalid", "The file is not a valid journal", extra={"issues": issues}
            ) from None

    # import: reading ------------------------------------------------------------------------
    def list(
        self, principal: Principal, key_parts: tuple[str, str | None], page: tuple[str | None, int]
    ) -> dict[str, Any]:
        """The imports of the client (and entity), newest first, keyset paged."""
        key = self._key(principal, *key_parts)
        self._decide(principal, READ_PERMISSION, (IMPORT_TYPE, "-", key.client))
        cursor, limit = page
        rows = self.imports.page(key, decode_cursor(cursor), limit + 1, self._now())
        more = len(rows) > limit
        items = rows[:limit]
        last = items[-1] if more else None
        return {
            "items": [import_view(dict(r)) for r in items],
            "nextCursor": encode_cursor(last["created_at"], str(last["id"])) if last else None,
        }

    def get(self, principal: Principal, import_id: str) -> dict[str, Any]:
        return import_view(self._import(principal, import_id, READ_PERMISSION))

    def lines(
        self, principal: Principal, import_id: str, page: tuple[str | None, int]
    ) -> dict[str, Any]:
        row = self._import(principal, import_id, READ_PERMISSION)
        cursor, limit = page
        found = self.imports.lines(row["firm_id"], row["id"], decode_line_cursor(cursor), limit + 1)
        items = found[:limit]
        more = len(found) > limit
        return {
            "items": [line_view(dict(r)) for r in items],
            "nextCursor": encode_line_cursor(items[-1]["line_no"]) if more else None,
        }

    # import: confirm and delete -------------------------------------------------------------
    def confirm(self, principal: Principal, import_id: str) -> dict[str, Any]:
        """Books a preview. 409 ``already_confirmed``, ``mapping_changed`` (make a new preview),
        ``mapping_incomplete`` (with the unmapped accounts) or ``already_imported``."""
        row = self._import(principal, import_id, WRITE_PERMISSION)
        if row["status"] == CONFIRMED:
            raise ProblemError(409, "already_confirmed", "The import is already confirmed")
        key = MappingKey(str(row["firm_id"]), str(row["client_id"]),
                         str(row["entity_id"]) if row["entity_id"] else None)  # fmt: skip
        mapping = self.mappings.get(key)
        targets = targets_of(mapping)
        _require_same_mapping(row, mapping)
        accounts = self.imports.accounts(key.firm, row["id"])
        missing = sorted(a for a in accounts if a not in targets)
        if missing:
            raise ProblemError(409, "mapping_incomplete", "Some accounts have no mapping",
                               extra={"unmappedAccounts": missing})  # fmt: skip
        try:
            done = self.imports.confirm(key.firm, row["id"], targets,
                                        (principal.audit_actor, self._now()))  # fmt: skip
        except DuplicateImportError:
            raise ProblemError(409, "already_imported", "This file is already imported") from None
        if done is None:
            raise not_found("not_found")  # expired or deleted meanwhile
        lines = done["line_count"]
        log.info("journal import confirmed",
                 extra=ctx(importId=import_id, lines=lines, status=CONFIRMED))  # fmt: skip
        return import_view(done)

    def delete(self, principal: Principal, import_id: str) -> None:
        """Deletes a preview; a confirmed import is 409 ``import_confirmed`` (it never changes)."""
        row = self._import(principal, import_id, WRITE_PERMISSION)
        if row["status"] == CONFIRMED:
            raise ProblemError(409, "import_confirmed", "A confirmed import cannot be deleted")
        if not self.imports.delete_preview(str(row["firm_id"]), row["id"], self._now()):
            raise not_found("not_found")
        log.info("journal import deleted", extra=ctx(importId=import_id))

    # the worker side ------------------------------------------------------------------------
    def expire_previews(self) -> int:
        """Deletes the previews past ``expires_at`` of every firm; returns how many. Runs whatever
        the flag says now: a preview made while it was on still expires. Blocking."""
        now = self._now()
        gone = 0
        for due in self.imports.expired(now, SWEEP_BATCH):
            gone += self.imports.delete_expired(str(due["firm_id"]), due["id"], now)
        if gone:
            log.info("journal previews expired", extra=ctx(count=gone))
        return gone


def _expected(if_match: str | None, version: int) -> int | None:
    """The version a PUT replaces: None to create the first mapping (no ``If-Match``, or the ``"0"``
    of the empty mapping's ``ETag``); else the ``If-Match`` version, required (428) and current
    (409 ``record_changed``)."""
    if version == 0:
        if if_match is not None and if_match.strip() not in ('"0"', 'W/"0"'):
            raise _changed(0)
        return None
    expected = if_match_version(if_match)
    if expected != version:
        raise _changed(version)
    return expected


def _changed(version: int) -> ProblemError:
    return ProblemError(409, "record_changed", "The record changed",
                        extra={"currentVersion": version})  # fmt: skip


def _require_same_mapping(row: dict[str, Any], mapping: dict[str, Any] | None) -> None:
    """409 ``mapping_changed`` when the mapping is not the version the preview was made with."""
    current = int(mapping["version"]) if mapping else None
    if current != row["mapping_version"]:
        raise ProblemError(409, "mapping_changed", "The account mapping changed; preview again",
                           extra={"mappingVersion": current or 0})  # fmt: skip
