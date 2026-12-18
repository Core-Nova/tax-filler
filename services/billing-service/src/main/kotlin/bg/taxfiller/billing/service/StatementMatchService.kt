package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.BearerTokenSource
import bg.taxfiller.billing.model.BillingPermissions
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.ClientNames
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.MatchProposal
import bg.taxfiller.billing.model.MatchViewer
import bg.taxfiller.billing.model.PayableInvoice
import bg.taxfiller.billing.model.PaymentEntry
import bg.taxfiller.billing.model.StatementLine
import bg.taxfiller.billing.model.StatementMatch
import bg.taxfiller.billing.model.StatementMatcher
import bg.taxfiller.billing.model.StatementMatching
import bg.taxfiller.billing.model.StatementSource
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.repository.PayableInvoiceReader
import bg.taxfiller.billing.repository.RecordReader
import bg.taxfiller.billing.repository.StatementImportStore
import bg.taxfiller.billing.repository.StatementMatchStore
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.web.NotFoundException
import java.time.Clock
import java.util.UUID

/** What reading a statement and its candidates takes: document-service, practice-service's names and the caller's token. */
data class StatementReads(
    val statements: StatementSource,
    val names: ClientNames,
    val tokens: BearerTokenSource,
)

/** The stores statement matching reads and writes, and the payment path a confirmation goes through. */
data class StatementMatchParts(
    val imports: StatementImportStore,
    val matches: StatementMatchStore,
    val invoices: PayableInvoiceReader,
    val records: RecordReader,
    val payments: PaymentService,
)

/**
 * Matches of the firm's own statement lines to its open invoices (AF41c). Proposals are made once per statement, when a
 * partner asks: the lines come from document-service and the candidates' names from practice-service, both with the
 * caller's token (outside the database transaction), and [StatementMatcher] decides. Only the line's place, amount,
 * currency and date are stored. Confirming records the payment through [PaymentService] (the same checks as a payment
 * by hand, an idempotency key made from the match) in the transaction that marks the match confirmed; confirming twice
 * records nothing new. Matches of restricted clients the caller is not assigned to are 404 and left out of lists.
 */
class StatementMatchService(
    private val parts: StatementMatchParts,
    private val reads: StatementReads,
    private val transactions: FirmTransactions,
    private val clock: Clock,
) {
    fun propose(
        caller: Caller,
        documentId: UUID,
    ): List<StatementMatch> {
        val firm = caller.firmId
        val import = transactions.inFirm(firm) { parts.imports.find(firm, documentId, forUpdate = false) } ?: throw NotFoundException()
        if (import.status == StatementMatching.PROPOSED) return list(caller, documentId, null)
        val token = reads.tokens.current()
        val lines = reads.statements.lines(documentId, token) ?: throw NotFoundException()
        val invoices = transactions.inFirm(firm) { parts.invoices.payable(firm, viewerOf(caller), MAX_INVOICES) }
        val names = namesOf(StatementMatcher.amountCandidates(lines, invoices), token)
        val proposals = StatementMatcher.propose(lines, invoices) { names[it.clientId to it.entityId].orEmpty() }
        return transactions.inFirm(firm) {
            val current = parts.imports.find(firm, documentId, forUpdate = true) ?: throw NotFoundException()
            if (current.status == StatementMatching.PENDING) {
                proposals.forEach { parts.matches.insert(stored(firm, documentId, it)) }
                parts.imports.markProposed(firm, documentId, caller.actorId, clock.instant())
            }
            parts.matches.forDocument(firm, documentId, null, viewerOf(caller))
        }
    }

    fun list(
        caller: Caller,
        documentId: UUID,
        status: String?,
    ): List<StatementMatch> =
        transactions.inFirm(caller.firmId) { parts.matches.forDocument(caller.firmId, documentId, status, viewerOf(caller)) }

    fun confirm(
        caller: Caller,
        id: UUID,
        requested: UUID?,
    ): StatementMatch =
        transactions.inFirm(caller.firmId) {
            val match = parts.matches.findForUpdate(caller.firmId, id, viewerOf(caller)) ?: throw NotFoundException()
            if (match.status == StatementMatching.CONFIRMED) return@inFirm match
            if (match.status == StatementMatching.REJECTED) {
                throw TransitionNotAllowedException(StatementMatching.REJECTED, StatementMatching.CONFIRMED)
            }
            val invoiceId = chosen(match, requested)
            recordPayment(caller, match, invoiceId)
            decided(caller, match.copy(status = StatementMatching.CONFIRMED, invoiceId = invoiceId))
        }

    fun reject(
        caller: Caller,
        id: UUID,
    ): StatementMatch =
        transactions.inFirm(caller.firmId) {
            val match = parts.matches.findForUpdate(caller.firmId, id, viewerOf(caller)) ?: throw NotFoundException()
            if (match.status == StatementMatching.REJECTED) return@inFirm match
            if (match.status == StatementMatching.CONFIRMED) {
                throw TransitionNotAllowedException(StatementMatching.CONFIRMED, StatementMatching.REJECTED)
            }
            decided(caller, match.copy(status = StatementMatching.REJECTED))
        }

    private fun recordPayment(
        caller: Caller,
        match: StatementMatch,
        invoiceId: UUID,
    ) {
        val invoice = parts.records.findForUpdate(InvoiceKind.table, caller.firmId, invoiceId) ?: throw NotFoundException()
        val target = ChangeTarget(InvoiceKind, caller, invoiceId, IfMatch.etag(invoice.version))
        val entry = PaymentEntry(match.amount, match.currency, match.bookedOn, BANK_TRANSFER, null)
        val key = UUID.nameUUIDFromBytes("$KEY_PREFIX${match.id}".toByteArray())
        parts.payments.record(PaymentCommand(target, key, "$KEY_PREFIX${match.id}:$invoiceId", entry))
    }

    private fun decided(
        caller: Caller,
        match: StatementMatch,
    ): StatementMatch {
        val done = match.copy(decidedBy = caller.actorId, decidedAt = clock.instant())
        parts.matches.decide(done)
        return done
    }

    /** The invoice a confirmation pays: the proposed one, or for an ambiguous match the candidate the caller names. */
    private fun chosen(
        match: StatementMatch,
        requested: UUID?,
    ): UUID {
        if (match.status == StatementMatching.PROPOSED) {
            val proposed = match.invoiceId ?: throw NotFoundException()
            if (requested != null && requested != proposed) throw ValidationFailedException(INVOICE_ID, NOT_CANDIDATE)
            return proposed
        }
        if (requested == null) throw ValidationFailedException(INVOICE_ID, REQUIRED)
        if (requested !in match.candidates) throw ValidationFailedException(INVOICE_ID, NOT_CANDIDATE)
        return requested
    }

    /** The names of the candidates' client groups and entities, read once per pair (at most [MAX_NAME_READS] pairs). */
    private fun namesOf(
        candidates: List<PayableInvoice>,
        token: String?,
    ): Map<Pair<UUID, UUID?>, List<String>> =
        candidates
            .map { it.clientId to it.entityId }
            .distinct()
            .take(MAX_NAME_READS)
            .associateWith { (client, entity) -> reads.names.names(client, entity, token) }

    private fun stored(
        firmId: UUID,
        documentId: UUID,
        proposal: MatchProposal,
    ): StatementMatch {
        val line: StatementLine = proposal.line
        return StatementMatch(
            id = UUID.randomUUID(),
            firmId = firmId,
            documentId = documentId,
            statementNo = line.statementNo,
            entryNo = line.entryNo,
            amount = line.amount,
            currency = line.currency,
            bookedOn = line.bookedOn,
            status = if (proposal.ambiguous) StatementMatching.AMBIGUOUS else StatementMatching.PROPOSED,
            basis = proposal.basis,
            invoiceId = if (proposal.ambiguous) null else proposal.candidates.single().id,
            candidates = proposal.candidates.map { it.id },
            clientIds = proposal.candidates.map { it.clientId }.distinct(),
            createdAt = clock.instant(),
        )
    }

    private fun viewerOf(caller: Caller) = MatchViewer(caller.sub, caller.may(BillingPermissions.CLIENT_RESTRICTED_READ))

    private companion object {
        /** The most open invoices one statement is matched against. */
        const val MAX_INVOICES = 5000

        /** The most client group and entity pairs whose names are read for one statement. */
        const val MAX_NAME_READS = 200
        const val BANK_TRANSFER = "bank_transfer"
        const val KEY_PREFIX = "statement-match:"
        const val INVOICE_ID = "invoiceId"
        const val NOT_CANDIDATE = "not_candidate"
        const val REQUIRED = "required"
    }
}
