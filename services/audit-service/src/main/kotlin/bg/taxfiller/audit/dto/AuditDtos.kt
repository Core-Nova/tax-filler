package bg.taxfiller.audit.dto

/** Response of `GET /v1/audit/me` (contracts/openapi/audit.yaml `AccessPage`). */
data class AccessPageDto(
    val items: List<AccessEntryDto>,
    val nextCursor: String?,
)

data class AccessEntryDto(
    val decisionId: String,
    val time: String,
    val actor: AccessActorDto,
    val service: String,
    val permission: String,
    val resourceType: String,
    val result: String,
    /** The client group the record was about (AF28), an opaque id; null outside a client. */
    val clientId: String? = null,
)

/** Why the actor could act (`delegate`, `staff`, `service`; null on a refusal), by which bundle, and their opaque id. */
data class AccessActorDto(
    val relationship: String?,
    val bundle: String?,
    val id: String,
)

/** Response of `GET /v1/audit/chain/{day}`. */
data class ChainReportDto(
    val day: String,
    val records: Long,
    val ok: Boolean,
    val lastHash: String?,
    val brokenAtSeq: Long?,
    val problem: String?,
)
