package bg.taxfiller.billing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `StatementMatchingSettings`: the client group that holds the firm's own bank statements (AF41c), or null. */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class StatementMatchingSettingsData(
    val ownClientId: UUID? = null,
)

/** `StatementImport`: one of the firm's own statements imported in document-service. */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class StatementImportData(
    val documentId: UUID,
    val clientId: UUID,
    val format: String,
    val transactionCount: Int,
    val status: String,
    val receivedAt: Instant,
    val proposedAt: Instant?,
    val proposedBy: String?,
)

/** `StatementImportList`. */
data class StatementImportList(
    val items: List<StatementImportData>,
)

/** `StatementMatch`: a proposal for one credit line and what became of it. */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class StatementMatchData(
    val id: UUID,
    val documentId: UUID,
    val statement: Int,
    val entry: Int,
    val amount: MoneyData,
    val bookedOn: LocalDate,
    val status: String,
    val basis: String?,
    val invoiceId: UUID?,
    val candidates: List<UUID>,
    val decidedBy: String?,
    val decidedAt: Instant?,
    val createdAt: Instant,
)

/** `StatementMatchList`. */
data class StatementMatchList(
    val items: List<StatementMatchData>,
)

/** `StatementMatchConfirm`: the candidate an ambiguous match is confirmed for. */
data class StatementMatchConfirm(
    val invoiceId: UUID? = null,
)

/** The query of `GET /v1/statement-matches`: the statement file (required) and a status of the contract's enum. */
data class StatementMatchParams(
    @field:NotNull val document: UUID? = null,
    @field:Pattern(regexp = "proposed|ambiguous|confirmed|rejected") val status: String? = null,
)

/** The query of `GET /v1/statement-imports`: a status of the contract's enum. */
data class StatementImportParams(
    @field:Pattern(regexp = "pending|proposed") val status: String? = null,
)
