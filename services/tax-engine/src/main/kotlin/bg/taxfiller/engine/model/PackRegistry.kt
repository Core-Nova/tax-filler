package bg.taxfiller.engine.model

import bg.taxfiller.jurisdiction.JurisdictionKey
import java.time.Instant
import java.util.UUID

/**
 * The status of a pack version in the registry (CY07). `draft`: registered, not served. `open`: served, new cases may
 * start. `closed`: served for existing cases, late and corrective returns and reprints, but no new case. `retired`:
 * withdrawn, never served again (terminal).
 */
enum class PackStatus(
    val code: String,
) {
    DRAFT("draft"),
    OPEN("open"),
    CLOSED("closed"),
    RETIRED("retired"),
    ;

    /** The statuses this one may change to; every change needs a second admin's approval. */
    fun next(): Set<PackStatus> =
        when (this) {
            DRAFT -> setOf(OPEN, RETIRED)
            OPEN -> setOf(CLOSED, RETIRED)
            CLOSED -> setOf(OPEN, RETIRED)
            RETIRED -> emptySet()
        }

    /** Served by the engine: open and closed packs (a closed year is still recomputed and reprinted). */
    val served: Boolean get() = this == OPEN || this == CLOSED

    companion object {
        fun of(code: String): PackStatus? = entries.firstOrNull { it.code == code }
    }
}

/** Where a pack's files are: built into this image (class path) or a bundle in the object store. */
enum class PackSource(
    val code: String,
) {
    IMAGE("image"),
    BUNDLE("bundle"),
    ;

    companion object {
        fun of(code: String): PackSource = entries.first { it.code == code }
    }
}

/** One pack version in the registry: `jurisdiction_pack`. Staff ids only, no personal data. */
data class RegisteredPack(
    val id: UUID,
    val key: JurisdictionKey,
    val packVersion: String,
    val checksum: String,
    val status: PackStatus,
    val opensAt: Instant?,
    val closesAt: Instant?,
    val source: PackSource,
    val bundleKey: String,
    val createdAt: Instant,
    val statusChangedAt: Instant,
    val publishedBy: String?,
    val publishedAt: Instant?,
    val approvedBy: String?,
    val approvedAt: Instant?,
) {
    /**
     * The status as of [now]: an open pack before its `opensAt` is not open yet (served as a draft: not at all), and
     * one past its `closesAt` is closed.
     */
    fun effectiveStatus(now: Instant): PackStatus =
        when {
            status != PackStatus.OPEN -> status
            opensAt != null && now < opensAt -> PackStatus.DRAFT
            closesAt != null && now >= closesAt -> PackStatus.CLOSED
            else -> PackStatus.OPEN
        }
}

/** Kind of a requested change: publishing a draft (draft to open) or any other status change. */
enum class ChangeKind(
    val code: String,
) {
    PUBLISH("publish"),
    STATUS("status"),
    ;

    companion object {
        fun of(code: String): ChangeKind = entries.first { it.code == code }
    }
}

/** State of a requested change. */
enum class ChangeState(
    val code: String,
) {
    PENDING("pending"),
    APPROVED("approved"),
    REJECTED("rejected"),
    ;

    companion object {
        fun of(code: String): ChangeState = entries.first { it.code == code }
    }
}

/** A requested status change of a pack (`pack_change`); it takes effect when a second admin approves it. */
data class PackChange(
    val id: UUID,
    val packId: UUID,
    val kind: ChangeKind,
    val fromStatus: PackStatus,
    val toStatus: PackStatus,
    val opensAt: Instant?,
    val closesAt: Instant?,
    val requestedBy: String,
    val requestedAt: Instant,
    val state: ChangeState,
    val decidedBy: String?,
    val decidedAt: Instant?,
)

/** What an admin asks for: a status for a registered pack, with the open dates (null: at once, no end). */
data class StatusRequest(
    val status: PackStatus,
    val opensAt: Instant?,
    val closesAt: Instant?,
)

/** A pack's files as a bundle: the file names inside the pack (`questions.yaml`, `templates/...`) and their bytes. */
data class PackFiles(
    val files: Map<String, ByteArray>,
)

/** A released version of an image pack (`history/<version>/` with its manifest checksum) that is not registered yet. */
data class ReleasedVersion(
    val key: JurisdictionKey,
    val packVersion: String,
    val checksum: String,
)

/** A jurisdiction users may see (`GET /v1/jurisdictions`): the served pack of a country and year with its header. */
data class OpenJurisdiction(
    val pack: RegisteredPack,
    val status: PackStatus,
    val currency: String,
    val languages: List<String>,
    val filingDeadline: java.time.LocalDate?,
)

/** The listing with the default jurisdiction (the newest open year of the default country), null when none is open. */
data class JurisdictionListing(
    val jurisdictions: List<OpenJurisdiction>,
    val default: OpenJurisdiction?,
)

/** The registry as an admin sees it; [imageVersions] is the version this engine serves for each jurisdiction. */
data class RegistryView(
    val packs: List<RegisteredPack>,
    val changes: List<PackChange>,
    val released: List<ReleasedVersion>,
    val imageVersions: Map<JurisdictionKey, String>,
    val now: Instant,
)

/** The error codes of the registry (problem `code`). */
object RegistryErrors {
    const val NOT_OPEN = "jurisdiction_not_open"
    const val PACK_NOT_FOUND = "pack_not_found"
    const val CHANGE_NOT_FOUND = "pack_change_not_found"
    const val VERSION_EXISTS = "pack_version_exists"
    const val VERSION_NOT_RELEASED = "pack_version_not_released"
    const val CHECKSUM_MISMATCH = "pack_checksum_mismatch"
    const val BUNDLE_INVALID = "pack_bundle_invalid"
    const val TRANSITION = "pack_status_transition_invalid"
    const val DATES = "pack_dates_invalid"
    const val CHANGE_PENDING = "pack_change_pending"
    const val NOT_PENDING = "pack_change_not_pending"
    const val SECOND_ADMIN_REQUIRED = "second_admin_required"
    const val JURISDICTION_NOT_SUPPORTED = "jurisdiction_not_supported"
}
