package bg.taxfiller.engine.dto

import java.time.Instant
import java.time.LocalDate

/** One jurisdiction of `GET /v1/jurisdictions` (CY07): the served pack of a country and tax year. */
data class JurisdictionDto(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val packChecksum: String,
    /** `open` (new cases may start) or `closed` (existing cases, late and corrective returns, reprints). */
    val status: String,
    val currency: String,
    val languages: List<String>,
    val filingDeadline: LocalDate?,
    val opensAt: Instant?,
    val closesAt: Instant?,
)

/** The default jurisdiction: the newest open year of the default country. */
data class JurisdictionRefDto(
    val country: String,
    val taxYear: Int,
)

data class JurisdictionsResponse(
    val jurisdictions: List<JurisdictionDto>,
    val default: JurisdictionRefDto?,
)

/** A registered pack version as admins see it. Staff ids only. */
data class RegisteredPackDto(
    val id: String,
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val checksum: String,
    val status: String,
    /** The status as of now: an open pack before `opensAt` is `draft`, one past `closesAt` is `closed`. */
    val effectiveStatus: String,
    /** The engine serves this version now (it is the image's version of its year and open or closed). */
    val served: Boolean,
    val source: String,
    val opensAt: Instant?,
    val closesAt: Instant?,
    val createdAt: Instant,
    val statusChangedAt: Instant,
    val publishedBy: String?,
    val publishedAt: Instant?,
    val approvedBy: String?,
    val approvedAt: Instant?,
)

/** A requested status change, pending or decided. */
data class PackChangeDto(
    val id: String,
    val packId: String,
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val kind: String,
    val fromStatus: String,
    val toStatus: String,
    val opensAt: Instant?,
    val closesAt: Instant?,
    val requestedBy: String,
    val requestedAt: Instant,
    val state: String,
    val decidedBy: String?,
    val decidedAt: Instant?,
)

/** A released snapshot of an image pack that can be published. */
data class ReleasedVersionDto(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val checksum: String,
)

data class PackRegistryResponse(
    val packs: List<RegisteredPackDto>,
    val changes: List<PackChangeDto>,
    val released: List<ReleasedVersionDto>,
)

/** Publish a released snapshot (`history/<version>/`) of an image pack. */
data class PublishReleasedRequest(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val opensAt: Instant? = null,
    val closesAt: Instant? = null,
)

/** Publish an uploaded bundle: a zip of the pack's files, base64. */
data class PublishUploadRequest(
    val bundle: String,
    val opensAt: Instant? = null,
    val closesAt: Instant? = null,
)

/** Ask for a status change of a registered pack. */
data class StatusChangeRequest(
    val status: String,
    val opensAt: Instant? = null,
    val closesAt: Instant? = null,
)
