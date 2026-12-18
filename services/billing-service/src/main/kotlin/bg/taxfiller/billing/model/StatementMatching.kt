package bg.taxfiller.billing.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Payload of document-service's `document.statement_imported` (AF41, schemaVersion 1): ids, the format and counts only.
 * Read tolerantly: fields this service does not know are ignored, so an additive change keeps working.
 */
data class StatementImportedEvent(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    val actorId: String? = null,
    val documentId: UUID,
    val clientId: UUID,
    val format: String,
    val statementCount: Int,
    val transactionCount: Int,
)

/** The subject this service takes and the codes of the statement matching module (AF41c). */
object StatementMatching {
    const val SUBJECT = "document.statement_imported"

    const val PENDING = "pending"
    const val PROPOSED = "proposed"

    const val AMBIGUOUS = "ambiguous"
    const val CONFIRMED = "confirmed"
    const val REJECTED = "rejected"

    const val BY_NUMBER = "number"
    const val BY_CLIENT_NAME = "client_name"
}

/** A statement of the firm's own account imported in document-service, waiting for proposals or proposed. */
data class StatementImport(
    val firmId: UUID,
    val documentId: UUID,
    val clientId: UUID,
    val format: String,
    val transactionCount: Int,
    val status: String,
    val receivedAt: Instant,
    val proposedAt: Instant? = null,
    val proposedBy: String? = null,
)

/**
 * One line of a statement as the matcher reads it: its place ([statementNo], [entryNo], 1-based), signed amount and
 * currency, booking date and the texts the evidence is looked for in. The texts are used in memory only, never kept.
 */
data class StatementLine(
    val statementNo: Int,
    val entryNo: Int,
    val amount: BigDecimal,
    val currency: String,
    val bookedOn: LocalDate,
    val reference: String?,
    val counterpartyName: String?,
)

/** An invoice that takes payments: what is still [open] on it in [currency], its [number] and its client group. */
data class PayableInvoice(
    val id: UUID,
    val clientId: UUID,
    val entityId: UUID?,
    val number: String,
    val open: BigDecimal,
    val currency: String,
)

/** What the matcher proposes for one credit line: one invoice ([candidates] of one) or several (ambiguous, none picked). */
data class MatchProposal(
    val line: StatementLine,
    val basis: String,
    val candidates: List<PayableInvoice>,
) {
    val ambiguous: Boolean get() = candidates.size > 1
}

/** A stored proposal and what became of it. */
data class StatementMatch(
    val id: UUID,
    val firmId: UUID,
    val documentId: UUID,
    val statementNo: Int,
    val entryNo: Int,
    val amount: BigDecimal,
    val currency: String,
    val bookedOn: LocalDate,
    val status: String,
    val basis: String?,
    val invoiceId: UUID?,
    val candidates: List<UUID>,
    val clientIds: List<UUID>,
    val decidedBy: String? = null,
    val decidedAt: Instant? = null,
    val createdAt: Instant,
)

/** Who may see what in a list: the caller's id and whether they see restricted clients. */
data class MatchViewer(
    val sub: String,
    val seeRestricted: Boolean,
)

/** The statement of a firm file as document-service serves it, read with the caller's token (AF41c). */
fun interface StatementSource {
    /** The lines of [documentId] in file order; null when document-service does not let the caller read it. */
    fun lines(
        documentId: UUID,
        bearerToken: String?,
    ): List<StatementLine>?
}

/** The names of a client group and an entity in practice-service, read with the caller's token. */
fun interface ClientNames {
    /** The names practice gives (the group's, and the entity's when [entityId] is set); none it refuses or lacks. */
    fun names(
        clientId: UUID,
        entityId: UUID?,
        bearerToken: String?,
    ): List<String>
}

/** 503 `document_unavailable`: document-service did not answer, so the statement could not be read. */
class DocumentUnavailableException :
    ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "document_unavailable", "The bank statement could not be read, try again shortly")
