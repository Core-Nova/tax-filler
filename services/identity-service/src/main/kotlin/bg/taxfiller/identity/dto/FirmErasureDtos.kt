package bg.taxfiller.identity.dto

import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Body of `POST /v1/firms/current/erasure-requests`: [clientId] left out means the whole firm. */
data class FirmErasureRequestBody(
    val clientId: UUID? = null,
    @field:NotNull @field:Pattern(regexp = "received|declined") val handover: String? = null,
)

data class KeptRecordsDto(
    val reason: String,
    val count: Long,
    val until: LocalDate?,
)

/** One expected service: `missing`, `clear`, `blocked` (with [reasons]) or `confirmed` (with counts). */
data class FirmErasureServiceDto(
    val service: String,
    val state: String,
    val reasons: List<String>,
    val confirmedAt: Instant?,
    val deleted: Map<String, Long>,
    val kept: List<KeptRecordsDto>,
)

data class FirmErasureDto(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID?,
    val status: String,
    val handover: String,
    val requestedBy: UUID,
    val requestedAt: Instant,
    val confirmedAt: Instant?,
    val notBefore: Instant?,
    val startedAt: Instant?,
    val completedAt: Instant?,
    val cancellable: Boolean,
    val services: List<FirmErasureServiceDto>,
)

data class FirmErasureListDto(
    val items: List<FirmErasureDto>,
)
