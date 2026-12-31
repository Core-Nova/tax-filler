"""Configuration from the environment, with local-development defaults."""

from __future__ import annotations

import os
from dataclasses import dataclass, field

from docscan.authz.record import DecisionSampling
from docscan.pipeline.adapters import configured_country

MB = 1024 * 1024

BUILD_ENV_NAMES = ("TAXFILLER_VERSION", "TAXFILLER_COMMIT", "TAXFILLER_BUILT_AT")


def _env(name: str, default: str) -> str:
    return os.environ.get(name, default)


def build_env() -> dict[str, str]:
    """The image build labels (``TAXFILLER_VERSION``, ``_COMMIT``, ``_BUILT_AT``) that are set."""
    return {n: os.environ[n] for n in BUILD_ENV_NAMES if n in os.environ}


@dataclass(frozen=True)
class Settings:
    port: int = field(default_factory=lambda: int(_env("PORT", "8085")))
    database_url: str = field(
        default_factory=lambda: _env(
            "DOCUMENT_DB_URL",
            "host=localhost port=5432 dbname=document user=document_svc password=dev-service",
        )
    )
    db_schema: str = field(default_factory=lambda: _env("DOCUMENT_DB_SCHEMA", "public"))
    # most connections of one process, as in the Kotlin services (libs/web DatabasePoolEnvironment):
    # all pools together must fit the server (scripts/db-connections.test.mjs)
    db_pool_max: int = field(default_factory=lambda: int(_env("DOCUMENT_DB_POOL_MAX", "5")))
    s3_endpoint: str = field(default_factory=lambda: _env("S3_ENDPOINT", "http://localhost:8333"))
    # Address the BROWSER can reach, used only to sign upload URLs; unset = s3_endpoint. Server-side
    # reads and writes always use s3_endpoint.
    s3_public_endpoint: str = field(default_factory=lambda: _env("S3_PUBLIC_ENDPOINT", ""))
    s3_access_key: str = field(default_factory=lambda: _env("S3_ACCESS_KEY", "dev-s3-access"))
    s3_secret_key: str = field(default_factory=lambda: _env("S3_SECRET_KEY", "dev-s3-secret"))
    s3_bucket: str = field(default_factory=lambda: _env("S3_BUCKET", "documents"))
    s3_region: str = field(default_factory=lambda: _env("S3_REGION", "us-east-1"))
    s3_prefix: str = field(default_factory=lambda: _env("S3_PREFIX", ""))
    nats_url: str = field(default_factory=lambda: _env("NATS_URL", "nats://localhost:4222"))
    # P06a: this service's NATS user (API and workers share it); empty = anonymous (compose only)
    nats_user: str = field(default_factory=lambda: _env("NATS_USER", ""))
    nats_password: str = field(default_factory=lambda: _env("NATS_PASSWORD", ""), repr=False)
    stream: str = field(default_factory=lambda: _env("DOCUMENT_STREAM", "DOCUMENT"))
    subject_prefix: str = field(default_factory=lambda: _env("DOCUMENT_SUBJECT_PREFIX", "document"))
    identity_stream: str = field(default_factory=lambda: _env("IDENTITY_STREAM", "IDENTITY"))
    user_deleted_subject: str = field(
        default_factory=lambda: _env("USER_DELETED_SUBJECT", "user.deleted")
    )
    erasure_completed_subject: str = field(
        default_factory=lambda: _env("ERASURE_COMPLETED_SUBJECT", "user.erasure_completed")
    )
    identity_stream_subjects: str = field(
        default_factory=lambda: _env("IDENTITY_STREAM_SUBJECTS", "user.>")
    )
    # V33: filing-service's FILING stream; the worker follows ``case.deleted`` and
    # ``case.health_data_erased`` on it
    filing_stream: str = field(default_factory=lambda: _env("FILING_STREAM", "FILING"))
    case_deleted_subject: str = field(
        default_factory=lambda: _env("CASE_DELETED_SUBJECT", "case.deleted")
    )
    health_data_erased_subject: str = field(
        default_factory=lambda: _env("HEALTH_DATA_ERASED_SUBJECT", "case.health_data_erased")
    )
    filing_stream_subjects: str = field(
        default_factory=lambda: _env("FILING_STREAM_SUBJECTS", "case.>")
    )
    consumer_prefix: str = field(default_factory=lambda: _env("CONSUMER_PREFIX", "document"))
    # CY14: the worker also drains the old country-less subject (as BG) until this is switched off
    scan_legacy_subject: bool = field(
        default_factory=lambda: _env("SCAN_LEGACY_SUBJECT", "true").lower() in ("1", "true", "yes")
    )
    # CY14: port of the worker's Prometheus endpoint (queue depth); 0 = off
    metrics_port: int = field(default_factory=lambda: int(_env("METRICS_PORT", "0")))
    jwks_uri: str = field(
        default_factory=lambda: _env("IDENTITY_JWKS_URI", "http://localhost:8081/oauth2/jwks")
    )
    issuer: str = field(default_factory=lambda: _env("IDENTITY_ISSUER", "http://localhost:8081"))
    audience: str = field(default_factory=lambda: _env("IDENTITY_AUDIENCE", "taxfiller-api"))
    upload_url_ttl: int = 600
    # download links in the data export (M14): short-lived, one object, GET only
    export_url_ttl: int = 900
    # V49: how long the export fills in text, page links and values (the BFF waits 15 s for the
    # whole answer) and how much of them it holds; past either they are named in `leftOut`
    export_parts_seconds: float = 8.0
    export_parts_max_bytes: int = 20 * MB
    max_bytes: int = field(default_factory=lambda: int(_env("UPLOAD_MAX_BYTES", str(20 * MB))))
    max_pages: int = 30
    # P08: ClamAV's clamd (INSTREAM over TCP), used while the flag document.malware_scan is on.
    # clamd's StreamMaxLength must be above max_bytes (docker-compose and the cluster set 25M).
    clamd_host: str = field(default_factory=lambda: _env("CLAMD_HOST", "localhost"))
    clamd_port: int = field(default_factory=lambda: int(_env("CLAMD_PORT", "3310")))
    clamd_timeout_seconds: float = field(
        default_factory=lambda: float(_env("CLAMD_TIMEOUT_SECONDS", "30"))
    )
    max_deliveries: int = 5
    stale_upload_seconds: int = 3600
    stuck_after_seconds: int = 120
    max_scan_attempts: int = 3
    sweep_interval_seconds: int = 60
    # AF11: days a file stays in the bin; then the daily purge (flag firm.bin_purge) deletes it, or
    # archives it while a retention rule holds it
    bin_retention_days: int = field(default_factory=lambda: int(_env("BIN_RETENTION_DAYS", "30")))
    bin_purge_interval_seconds: int = field(
        default_factory=lambda: int(_env("BIN_PURGE_INTERVAL_SECONDS", "86400"))
    )
    bin_purge_batch: int = 200
    # AF41 (flag firm.journal_import): an unconfirmed journal import preview is kept this many days,
    # then the worker's clean-up deletes it (reads stop showing it at once)
    journal_preview_ttl_days: int = field(
        default_factory=lambda: int(_env("JOURNAL_PREVIEW_TTL_DAYS", "7"))
    )
    # AF28 (flag firm.data_protection): a client's export. The worker looks for exports to build,
    # expire or give up every interval; a zip is kept for ttl days and its link lasts link_ttl
    # seconds; an export still collecting after collect_minutes failed (the BFF gave up); one
    # part of the records is at most part_max_bytes.
    client_export_interval_seconds: int = field(
        default_factory=lambda: int(_env("CLIENT_EXPORT_INTERVAL_SECONDS", "30"))
    )
    client_export_ttl_days: int = field(
        default_factory=lambda: int(_env("CLIENT_EXPORT_TTL_DAYS", "7"))
    )
    client_export_link_ttl: int = 900
    client_export_collect_minutes: int = 60
    client_export_part_max_bytes: int = 25 * MB
    # AF27 (flag firm.firm_export): the firm-wide export runs in the same worker loop and keeps
    # the client export's ttl and link_ttl. A run over max_files or max_bytes fails too_large; one
    # still unfinished max_run_seconds after it first started fails timed_out; a run holds its job
    # for lease_seconds after each client (a crashed run is taken over after that); after
    # max_attempts runs that did not finish it fails build_failed.
    firm_export_max_files: int = field(
        default_factory=lambda: int(_env("FIRM_EXPORT_MAX_FILES", "50000"))
    )
    firm_export_max_bytes: int = field(
        default_factory=lambda: int(_env("FIRM_EXPORT_MAX_BYTES", "21474836480"))
    )
    firm_export_max_run_seconds: int = field(
        default_factory=lambda: int(_env("FIRM_EXPORT_MAX_RUN_SECONDS", "21600"))
    )
    firm_export_lease_seconds: int = 1800
    firm_export_max_attempts: int = 3
    # K24: every scan runs in a child process (pipeline.sandbox). Wall-clock limit for one file (a
    # 30-page scan: 36 to 50 s on 1 to 12 CPUs, 202 s on 0.2 CPU; the worker keeps the job alive
    # meanwhile, so the queue's ack wait and the sweeper's age do not limit it), address-space limit
    # in MB (Linux only, 0 = none), scans one child serves before it is replaced, and
    # "process" | "inline" (inline is for debugging in one process; there is no limit then).
    scan_timeout_seconds: float = field(
        default_factory=lambda: float(_env("SCAN_TIMEOUT_SECONDS", "600"))
    )
    scan_memory_limit_mb: int = field(
        default_factory=lambda: int(_env("SCAN_MEMORY_LIMIT_MB", "8192"))
    )
    scan_child_max_scans: int = field(
        default_factory=lambda: int(_env("SCAN_CHILD_MAX_SCANS", "50"))
    )
    # a scan stopped (time or crash) on the n-th delivery of its job rejects the document; before
    # that the job is tried again. The count is the queue's delivery number, so a pod that died on
    # the file counts, too. The worker tells the queue every scan_heartbeat_seconds that it lives.
    scan_kill_deliveries: int = field(
        default_factory=lambda: int(_env("SCAN_KILL_DELIVERIES", "2"))
    )
    scan_heartbeat_seconds: float = 30.0
    scan_isolation: str = field(default_factory=lambda: _env("SCAN_ISOLATION", "process"))
    log_level: str = field(default_factory=lambda: _env("LOG_LEVEL", "INFO"))
    # decision records (PV08): the AUDIT stream and the sampling of owners' own allows
    service_name: str = "document-service"
    audit_stream: str = field(default_factory=lambda: _env("AUDIT_STREAM", "AUDIT"))
    audit_subject_prefix: str = field(default_factory=lambda: _env("AUDIT_SUBJECT_PREFIX", "audit"))
    # the firm search feed (AX12): libs/messaging SearchEvents, stream SEARCH, subjects search.>
    search_stream: str = field(default_factory=lambda: _env("SEARCH_STREAM", "SEARCH"))
    search_subject_prefix: str = field(
        default_factory=lambda: _env("SEARCH_SUBJECT_PREFIX", "search")
    )
    owner_read_sample_rate: float = field(
        default_factory=lambda: float(_env("AUDIT_OWNER_READ_SAMPLE_RATE", "0.0"))
    )
    owner_write_sample_rate: float = field(
        default_factory=lambda: float(_env("AUDIT_OWNER_WRITE_SAMPLE_RATE", "1.0"))
    )
    # revoked-grant cache (PV11): identity's GRANTS stream, replayed this far back on start
    grants_stream: str = field(default_factory=lambda: _env("GRANTS_STREAM", "GRANTS"))
    grants_subject_prefix: str = field(
        default_factory=lambda: _env("GRANTS_SUBJECT_PREFIX", "identity.grant")
    )
    revoked_replay_seconds: int = 600
    # firm files (AX11): the access projection follows identity's MEMBERS and practice's PRACTICE
    members_stream: str = field(default_factory=lambda: _env("MEMBERS_STREAM", "MEMBERS"))
    members_subject_prefix: str = field(
        default_factory=lambda: _env("MEMBERS_SUBJECT_PREFIX", "identity")
    )
    practice_stream: str = field(default_factory=lambda: _env("PRACTICE_STREAM", "PRACTICE"))
    practice_subject_prefix: str = field(
        default_factory=lambda: _env("PRACTICE_SUBJECT_PREFIX", "practice")
    )
    # L1-12: compliance-service's COMPLIANCE stream; the worker follows the release of held files
    compliance_stream: str = field(default_factory=lambda: _env("COMPLIANCE_STREAM", "COMPLIANCE"))
    compliance_stream_subjects: str = field(
        default_factory=lambda: _env("COMPLIANCE_STREAM_SUBJECTS", "compliance.>")
    )
    evidence_released_subject: str = field(
        default_factory=lambda: _env(
            "EVIDENCE_RELEASED_SUBJECT", "compliance.aml.evidence_released.v1"
        )
    )
    evidence_checked_subject: str = field(
        default_factory=lambda: _env(
            "EVIDENCE_CHECKED_SUBJECT", "compliance.aml.evidence_checked.v1"
        )
    )

    # AC09: key-encryption keys of the taxpayers' data keys (`kid:base64key,...`, 32 bytes each) and
    # the one new keys are wrapped with; empty = a public development key, which is refused for new
    # keys behind an https issuer. Unwrapped data keys stay in memory at most this many seconds.
    data_keks: str = field(default_factory=lambda: _env("DOCUMENT_DATA_KEKS", ""))
    data_kek_active: str = field(default_factory=lambda: _env("DOCUMENT_DATA_KEK_ACTIVE", ""))
    data_key_cache_seconds: float = field(
        default_factory=lambda: float(_env("DOCUMENT_DATA_KEY_CACHE_SECONDS", "300"))
    )
    data_key_cache_size: int = 10_000

    # Flags this environment turns on for everyone (comma-separated keys of flags/registry.yaml);
    # default none. Until the service reads admin-service's snapshot this is how an environment
    # turns on `firm.files`.
    flags_enabled: str = field(default_factory=lambda: _env("DOCUMENT_FLAGS_ENABLED", ""))

    @property
    def flags_enabled_keys(self) -> list[str]:
        return [k.strip() for k in self.flags_enabled.split(",") if k.strip()]

    # Admin-service's flag snapshot (docscan.events.flag_refresh). Read only when the base URL, the
    # token URL and the client secret are all set; otherwise the service runs on
    # DOCUMENT_FLAGS_ENABLED and the registry defaults alone. The token is a client-credentials
    # token with scope flags:read.
    flags_admin_url: str = field(default_factory=lambda: _env("ADMIN_URL", ""))
    flags_token_url: str = field(default_factory=lambda: _env("FLAGS_TOKEN_URL", ""))
    flags_client_id: str = field(
        default_factory=lambda: _env("FLAGS_CLIENT_ID", "taxfiller-document-service")
    )
    flags_client_secret: str = field(
        default_factory=lambda: _env("FLAGS_CLIENT_SECRET", ""), repr=False
    )
    flags_environment: str = field(default_factory=lambda: _env("FLAGS_ENVIRONMENT", ""))
    flags_refresh_seconds: float = field(
        default_factory=lambda: float(_env("FLAGS_REFRESH_SECONDS", "30"))
    )
    flags_timeout_seconds: float = field(
        default_factory=lambda: float(_env("FLAGS_TIMEOUT_SECONDS", "3"))
    )

    @property
    def flags_snapshot_configured(self) -> bool:
        return bool(
            self.flags_admin_url.strip()
            and self.flags_token_url.strip()
            and self.flags_client_secret
        )

    @property
    def signing_endpoint(self) -> str:
        """Endpoint the pre-signed URLs are signed for (SigV4 signs the host)."""
        return self.s3_public_endpoint.strip() or self.s3_endpoint

    @property
    def scan_country(self) -> str:
        """The country this process queues scans for and, in the worker, consumes them for
        (``SCAN_COUNTRY``, default ``BG``). Until the document row carries the country of its case
        (CY09) the publisher's configured country stands in for it, as ``FILING_COUNTRY`` does in
        filing-service."""
        return configured_country()

    def scan_subject_for(self, country: str) -> str:
        """``document.scan.requested.<CC>``: the queue of one country's scanner workers (CY14)."""
        return f"{self.subject_prefix}.scan.requested.{country.upper()}"

    @property
    def scan_subject(self) -> str:
        """Where this process publishes scan jobs: the subject of its own country."""
        return self.scan_subject_for(self.scan_country)

    @property
    def legacy_scan_subject(self) -> str:
        """The pre-CY14 country-less subject. Still consumed (as BG) for one release so jobs queued
        before the upgrade are not lost; nothing publishes to it any more. REMOVE with the
        ``SCAN_LEGACY_SUBJECT`` setting one release after CY14 shipped."""
        return f"{self.subject_prefix}.scan"

    def event_subject(self, name: str) -> str:
        return f"{self.subject_prefix}.{name}"

    @property
    def stream_subjects(self) -> list[str]:
        return [f"{self.subject_prefix}.>"]

    @property
    def audit_stream_subjects(self) -> list[str]:
        return [f"{self.audit_subject_prefix}.>"]

    @property
    def search_stream_subjects(self) -> list[str]:
        return [f"{self.search_subject_prefix}.>"]

    def search_subject(self, name: str) -> str:
        """``search.doc.upserted.v1`` / ``search.doc.removed.v1`` for ``upserted`` / ``removed``."""
        return f"{self.search_subject_prefix}.doc.{name}.v1"

    @property
    def grants_stream_subjects(self) -> list[str]:
        return [f"{self.grants_subject_prefix}.>"]

    @property
    def grant_revoked_subject(self) -> str:
        return f"{self.grants_subject_prefix}.revoked.v1"

    @property
    def decision_subject(self) -> str:
        return f"{self.audit_subject_prefix}.decision.v1"

    @property
    def decision_sampling(self) -> DecisionSampling:
        return DecisionSampling(self.owner_read_sample_rate, self.owner_write_sample_rate)
