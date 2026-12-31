"""Wiring of the firm files module: repositories over the shared pool, the access decisions with
the flag client and the decision auditor, the use cases."""

from __future__ import annotations

from dataclasses import dataclass

from docscan.clients.bus import Bus
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.doctypes import load_registry
from docscan.firmretention import load_rules
from docscan.firmsort.engine import build_sorter
from docscan.firmsort.read import InProcessReader, SandboxedReader, TextReader
from docscan.flags import FlagClient
from docscan.pipeline.adapters import current_adapter
from docscan.repositories.db import Database
from docscan.services.audit import DecisionAuditor

from .access import AccessFollower, FileAccess
from .bridges import BridgeService
from .bridges_repository import BridgeRepository
from .erasure import EntityRetentionService
from .evidence import EvidenceService
from .evidence_repository import EvidenceRepository
from .export import ClientExportService
from .export_build import ExportBuilder
from .export_store import ExportStore
from .firm_export import FirmExportService
from .firm_export_build import ArchiveWriter, FirmExportBuilder
from .firm_export_repository import FirmExportRepository
from .ingest import IngestService
from .journal import JournalImportService
from .journal_csv import plain_eik
from .journal_repository import AccountMappingRepository, JournalImportRepository
from .kinds import RecordKindService
from .model import KINDS
from .purge import BinPurge
from .repository import AccessRepository, FileRepository, FirmDatabase
from .retention_repository import EntityRetentionRepository
from .scope_erasure import ScopeErasureService
from .scope_erasure_repository import ScopeErasureRepository
from .service import FileService
from .sort_repository import SortRepository
from .sorting import SortingService
from .special import FileTypes
from .statement import StatementService
from .statement_repository import StatementRepository
from .store import StoreService
from .store_repository import StoreRepository


@dataclass(frozen=True)
class FileAccessDeps:
    flags: FlagClient
    audit: DecisionAuditor | None


def build_file_service(
    settings: Settings, db: Database, storage: Storage, bus: Bus | None, deps: FileAccessDeps
) -> FileService:
    firm_db = FirmDatabase(db)
    access = FileAccess(AccessRepository(firm_db), deps.flags, deps.audit)
    service = FileService(settings, FileRepository(firm_db), access, storage, bus)
    service.sorting = build_sorting_service(
        settings, firm_db, access, storage, (deps.flags, bus, None)
    )
    service.sorting.files = service
    service.statements = StatementService(
        settings, StatementRepository(firm_db), access, (storage, deps.flags, bus)
    )
    service.statements.files = service
    service.retention = load_rules(settings.scan_country)
    service.entity_settings = EntityRetentionRepository(firm_db)  # AF28: retention per entity
    service.entity_retention = EntityRetentionService(  # AF28, flag firm.data_protection
        settings, service.entity_settings, (access, deps.flags, storage, service.retention)
    )
    service.entity_retention.files = service
    service.store = StoreService(settings, service, StoreRepository(firm_db), storage)
    service.exports = ClientExportService(  # AF28, flag firm.data_protection
        settings, ExportStore(storage, firm_db), (access, deps.flags)
    )
    service.firm_exports = FirmExportService(  # AF27, flags firm.files and firm.firm_export
        settings, FirmExportRepository(firm_db), (access, storage, deps.flags)
    )
    service.bridges = BridgeService(  # AF41 phase 2, flag firm.bookkeeping_bridges
        settings.scan_country, BridgeRepository(firm_db), (access, deps.flags, service.statements)
    )
    service.journal = build_journal_service(settings, firm_db, access, deps.flags)  # AF41
    service.ingest = IngestService(service)  # AF14a: e-mail attachments from conversation-service
    service.types = FileTypes(  # TX21: the document type of a file, papers with special data
        load_registry(settings.scan_country, KINDS), access
    )
    service.kinds = RecordKindService(access)  # AF52: the lifecycles, for any member of the firm
    return service


def adapter_eik(value: str) -> bool:
    """The EIK check of the scanner country's adapter (the checksum, BG), read at call time; a
    country without an EIK rule falls back to 9 or 13 digits."""
    rule = current_adapter().identifiers.get("eik")
    return rule.validate(value) if rule is not None else plain_eik(value)


def build_journal_service(
    settings: Settings, firm_db: FirmDatabase, access: FileAccess, flags: FlagClient
) -> JournalImportService:
    """AF41, flag firm.journal_import: the account mappings and the journal imports."""
    repos = (AccountMappingRepository(firm_db), JournalImportRepository(firm_db))
    return JournalImportService(settings, repos, (access, flags, adapter_eik))


def build_journal_sweep(
    settings: Settings, db: Database, flags: FlagClient
) -> JournalImportService:
    """AF41: the expiry of journal import previews, for the worker (no decisions are made)."""
    firm_db = FirmDatabase(db)
    access = FileAccess(AccessRepository(firm_db), flags, None)
    return build_journal_service(settings, firm_db, access, flags)


def build_export_builder(settings: Settings, db: Database, storage: Storage) -> ExportBuilder:
    """AF28: builds, expires and gives up clients' exports, for the worker."""
    return ExportBuilder(settings, ExportStore(storage, FirmDatabase(db)))


def build_firm_export_builder(
    settings: Settings, db: Database, storage: Storage
) -> FirmExportBuilder:
    """AF27: runs and expires firm-wide exports, for the worker."""
    firm_db = FirmDatabase(db)
    stores = (ExportStore(storage, firm_db), ArchiveWriter(storage))
    return FirmExportBuilder(settings, FirmExportRepository(firm_db), stores)


def build_bin_purge(
    settings: Settings, db: Database, storage: Storage, flags: FlagClient, bus: Bus | None
) -> BinPurge:
    """AF11: the daily purge of the bin (flag ``firm.bin_purge``), for the worker."""
    firm_db = FirmDatabase(db)
    parts = (FileRepository(firm_db), StoreRepository(firm_db), EntityRetentionRepository(firm_db))
    return BinPurge(settings, parts, (storage, flags, bus), load_rules(settings.scan_country))


def build_evidence_service(
    settings: Settings, db: Database, storage: Storage, bus: Bus | None
) -> EvidenceService:
    """L1-12: ends the hold on firm files compliance-service let go of, for the worker."""
    firm_db = FirmDatabase(db)
    repos = (EvidenceRepository(firm_db), EntityRetentionRepository(firm_db))
    return EvidenceService(settings, repos, (storage, bus), load_rules(settings.scan_country))


def build_scope_erasure(
    settings: Settings, db: Database, storage: Storage, bus: Bus | None
) -> ScopeErasureService:
    """V48: the deletion of a whole firm and of a client group, for the worker."""
    firm_db = FirmDatabase(db)
    shared = (storage, bus, ExportStore(storage, firm_db))
    rules = load_rules(settings.scan_country)
    return ScopeErasureService(settings, ScopeErasureRepository(firm_db), shared, rules)


def build_sorting_service(
    settings: Settings,
    firm_db: FirmDatabase,
    access: FileAccess,
    storage: Storage,
    shared: tuple[FlagClient, Bus | None, TextReader | None],
) -> SortingService:
    """AF12: the template rules of the scanner's country (loaded once, here), the text reader (a
    child process with limits unless ``SCAN_ISOLATION=inline``) and the firm's keywords."""
    flags, bus, reader = shared
    chosen = reader or (
        InProcessReader() if settings.scan_isolation == "inline" else SandboxedReader()
    )
    sorter = build_sorter(frozenset(KINDS))
    return SortingService(settings, SortRepository(firm_db), access, storage,
                          (flags, chosen, sorter, bus))  # fmt: skip


def build_access_follower(settings: Settings, db: Database) -> AccessFollower:
    prefixes = (settings.members_subject_prefix, settings.practice_subject_prefix)
    return AccessFollower(AccessRepository(FirmDatabase(db)), prefixes)
