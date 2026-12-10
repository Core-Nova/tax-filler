"""Wiring of the firm files module: repositories over the shared pool, the access decisions with
the flag client and the decision auditor, the use cases."""

from __future__ import annotations

from dataclasses import dataclass

from docscan.api.audit import DecisionAuditor
from docscan.api.bus import Bus
from docscan.api.config import Settings
from docscan.api.db import Database
from docscan.api.storage import Storage
from docscan.flags import FlagClient

from .access import AccessFollower, FileAccess
from .repository import AccessRepository, FileRepository, FirmDatabase
from .service import FileService


@dataclass(frozen=True)
class FileAccessDeps:
    flags: FlagClient
    audit: DecisionAuditor | None


def build_file_service(
    settings: Settings, db: Database, storage: Storage, bus: Bus | None, deps: FileAccessDeps
) -> FileService:
    firm_db = FirmDatabase(db)
    access = FileAccess(AccessRepository(firm_db), deps.flags, deps.audit)
    return FileService(settings, FileRepository(firm_db), access, storage, bus)


def build_access_follower(settings: Settings, db: Database) -> AccessFollower:
    prefixes = (settings.members_subject_prefix, settings.practice_subject_prefix)
    return AccessFollower(AccessRepository(FirmDatabase(db)), prefixes)
