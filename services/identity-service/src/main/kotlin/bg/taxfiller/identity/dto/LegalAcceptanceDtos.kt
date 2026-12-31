package bg.taxfiller.identity.dto

import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate

/** One document the person accepts, at the version they were shown (`Legal-Version` of `GET /v1/legal/{document}`; V46). */
data class AcceptedDocumentDto(
    @field:NotBlank @field:Size(max = 40) val document: String,
    @field:NotBlank @field:Size(max = 40) val version: String,
)

/** `POST /v1/firms/current/acceptances` and `POST /v1/users/me/accountant-profile/acceptances`. */
data class LegalAcceptanceRequest(
    @field:NotNull @field:Valid @field:Size(min = 1, max = 5) val acceptances: List<AcceptedDocumentDto>?,
)

/** One document the firm or the accountant needs, with the newest acceptance on record. */
data class LegalAcceptanceDto(
    val document: String,
    val currentVersion: String,
    /** The day the version in force applies from; null while it is a draft. */
    val effectiveDate: LocalDate?,
    /** The day it applies to this firm or accountant (30 days after its e-mail when told late); null while it is a draft. */
    val appliesOn: LocalDate?,
    val material: Boolean,
    /** What changed in the version in force, per language; empty when none is written. */
    val changes: Map<String, String>,
    /** The version accepted last; null when none was. */
    val acceptedVersion: String?,
    val acceptedAt: Instant?,
    /** The account id of the person who accepted; for a firm the partner who bound it. */
    val acceptedBy: String?,
    val requiresAcceptance: Boolean,
)

/** What a firm or an accountant accepted and what is missing (V46). */
data class LegalAcceptancesDto(
    val requiresAcceptance: Boolean,
    val documents: List<LegalAcceptanceDto>,
)
