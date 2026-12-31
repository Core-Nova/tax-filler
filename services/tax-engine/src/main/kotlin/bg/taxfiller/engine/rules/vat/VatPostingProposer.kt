package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.engine.model.VatCredit
import bg.taxfiller.engine.model.VatDocumentKind
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatPosting
import bg.taxfiller.engine.model.VatPostingLine
import bg.taxfiller.engine.model.VatPostingRequest
import bg.taxfiller.engine.model.VatProposal
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth

/** One line of a document with what the rules need to know: the [rate] it has in this year, and its tax as printed. */
private class PostingLine(
    val base: BigDecimal,
    val vat: BigDecimal,
    /** Null when it is none of the year's rates. */
    val rate: BigDecimal?,
    val reason: String,
    val problems: List<String>,
)

/** A row of the ledgers one line asks for; rows with the same [ledger], type, document and month are added up. */
private class PostingPart(
    val rule: VatPostingRule,
    /** The row books our protocol, not the document of the request. */
    val protocol: Boolean,
    val ledger: VatLedgerName,
    val type: String,
    val operationKind: String?,
    val amounts: Map<String, BigDecimal>,
)

/**
 * From one confirmed document to its ledger rows (TX10), by the ordered rules of `vat-postings.yaml`. A proposal: every rule names
 * its reason, and wherever a fact is missing or the law leaves a choice the answer says what a person must decide.
 */
class VatPostingProposer(
    private val pack: VatPack,
    private val identifiers: HomeIdentifierCheck,
) {
    private val postings = pack.postings

    fun propose(request: VatPostingRequest): VatProposal {
        val place = placeOf(request)
        val lines = request.lines.map(::lineOf)
        val rules = lines.map { line -> postings.rules.firstOrNull { matches(it.condition, request, place, line) } }
        val undecided =
            lines.zip(rules).filter { it.second == null }.map { (line, _) ->
                postings.undecided.firstOrNull { matches(it.condition, request, place, line) }?.person ?: NO_RULE
            }
        val used = rules.filterNotNull().distinct()
        val parts = lines.zip(rules).flatMap { (line, rule) -> rule?.let { partsOf(request, line, it) }.orEmpty() }
        val protocol = used.any { it.protocol }
        val rows =
            parts
                .groupBy { listOf(it.ledger, it.type, it.protocol, it.rule.period) }
                .values
                .map { posting(request, it) }
        val persons =
            undecided + lines.flatMap { it.problems } + used.flatMap { it.person } +
                creditReasons(request, used) + partnerReasons(request) + advanceReasons(request, used) +
                listOf(PROTOCOL_NEEDED).filter { protocol && !hasProtocol(request) } +
                listOf(RECEIVED_INVOICE).filter { ownProtocol(request) && used.any { rule -> rule.rows.any { it.received } } }
        return VatProposal(rows, protocol, persons.distinct().map { PackNote(it, postings.personReasons.getValue(it)) })
    }

    private fun placeOf(request: VatPostingRequest): VatPartnerPlace {
        val partner = request.partner
        val main = pack.main
        val vat = partner.vatNumber?.trim()?.uppercase()
        val prefix = vat?.take(PREFIX)?.takeIf { p -> p.isNotEmpty() && p.all(Char::isLetter) }
        val country =
            (partner.country?.trim()?.uppercase() ?: prefix)
                ?: main.partnerIds.homePrefix.takeIf { partner.identifier?.let(identifiers::isValid) == true }
        return when {
            country.isNullOrEmpty() -> VatPartnerPlace.UNKNOWN
            country == main.partnerIds.homePrefix -> VatPartnerPlace.DOMESTIC
            main.memberStates.any { it.country == country || it.prefix == country } -> VatPartnerPlace.EU
            else -> VatPartnerPlace.THIRD
        }
    }

    private fun lineOf(line: VatPostingLine): PostingLine {
        val stated = line.rate?.toBigDecimalOrNull()
        val printed = line.vat
        val rate =
            when {
                stated != null ->
                    pack.main.rates
                        .firstOrNull { it.rate.compareTo(stated) == 0 }
                        ?.rate
                printed == null || printed.isZero() -> BigDecimal.ZERO
                else ->
                    pack.main.rates
                        .firstOrNull { close(taxOf(line.base, it.rate), printed, line.base) }
                        ?.rate
            }
        val vat = printed ?: rate?.let { taxOf(line.base, it) } ?: ZERO
        val problems =
            listOfNotNull(
                RATE_UNKNOWN.takeIf { rate == null },
                VAT_MISMATCH.takeIf { rate != null && !close(taxOf(line.base, rate), vat, line.base) },
            )
        return PostingLine(line.base, vat, rate, line.noVatReason ?: NONE, problems)
    }

    private fun taxOf(
        base: BigDecimal,
        rate: BigDecimal,
    ): BigDecimal = Amounts.round(Amounts.percentOf(base, rate))

    /** A printed tax may differ by a cent for rounding; a line without a base has only its tax. */
    private fun close(
        expected: BigDecimal,
        printed: BigDecimal,
        base: BigDecimal,
    ): Boolean = base.isZero() || (expected - printed).abs() <= pack.main.tolerance.document

    private fun matches(
        condition: VatPostingCondition,
        request: VatPostingRequest,
        place: VatPartnerPlace,
        line: PostingLine,
    ): Boolean =
        matchesPartner(condition, request, place) &&
            matchesDocument(condition, request) &&
            (condition.rate == null || matchesRate(condition.rate, line)) &&
            (condition.reasons == null || line.reason in condition.reasons)

    private fun matchesPartner(
        condition: VatPostingCondition,
        request: VatPostingRequest,
        place: VatPartnerPlace,
    ): Boolean =
        (condition.partner == null || place in condition.partner) &&
            (condition.vatNumber == null || condition.vatNumber == !request.partner.vatNumber.isNullOrBlank())

    private fun matchesDocument(
        condition: VatPostingCondition,
        request: VatPostingRequest,
    ): Boolean =
        (condition.side == null || condition.side == request.side) &&
            (condition.kinds == null || request.kind in condition.kinds) &&
            (condition.supply == null || condition.supply == (request.supply?.name ?: UNKNOWN)) &&
            (condition.privateUse == null || condition.privateUse == request.privateUse) &&
            (condition.operationKind == null || (request.operationKind ?: NONE) in condition.operationKind)

    private fun matchesRate(
        rate: String,
        line: PostingLine,
    ): Boolean =
        when (rate) {
            ZERO_RATE -> line.rate != null && line.rate.isZero()
            TAXED -> !line.vat.isZero() || (line.rate != null && !line.rate.isZero())
            else -> line.rate != null && line.rate.compareTo(rate.toBigDecimal()) == 0
        }

    private fun partsOf(
        request: VatPostingRequest,
        line: PostingLine,
        rule: VatPostingRule,
    ): List<PostingPart> {
        // our own protocol says nothing of the supplier's document: a person enters that row
        return rule.rows.filterNot { it.received && ownProtocol(request) }.map { row ->
            val type = if (row.received || rule.type == BY_KIND) postings.kinds.getValue(request.kind) else rule.type
            val amounts =
                row.amounts.mapValues { (_, source) -> amountOf(source, line) } +
                    row.credit?.let { creditAmounts(request, line, amountOf(it, line)) }.orEmpty()
            val protocol = rule.protocol && !row.received && !ownProtocol(request)
            PostingPart(rule, protocol, row.ledger, type, request.operationKind.takeIf { row.operationKind }, amounts)
        }
    }

    private fun amountOf(
        source: VatAmountSource,
        line: PostingLine,
    ): BigDecimal =
        when (source) {
            VatAmountSource.BASE -> line.base
            VatAmountSource.VAT -> line.vat
            VatAmountSource.COMPUTED_VAT -> taxOf(line.base, pack.main.standardRate)
        }

    private fun creditAmounts(
        request: VatPostingRequest,
        line: PostingLine,
        tax: BigDecimal,
    ): Map<String, BigDecimal> {
        val columns = postings.credit.getValue(creditOf(request))
        columns.together?.let { return mapOf(it to line.base + tax) }
        return mapOf(requireNotNull(columns.base) to line.base, requireNotNull(columns.tax) to tax)
    }

    /** The decision given, else what is usual: no credit for an expense the law excludes, full credit for the rest. */
    private fun creditOf(request: VatPostingRequest): VatCredit =
        request.credit ?: if (excluded(request)) VatCredit.NONE else VatCredit.FULL

    private fun excluded(request: VatPostingRequest): Boolean = pack.main.expenseKinds.any { it.code == request.expenseKind }

    private fun posting(
        request: VatPostingRequest,
        parts: List<PostingPart>,
    ): VatPosting {
        val first = parts.first()
        val rules = parts.map { it.rule }.distinct()
        val sign = if (pack.isNegative(request.kind) && parts.flatMap { it.amounts.values }.total().signum() > 0) -1 else 1
        val sums =
            parts
                .flatMap { it.amounts.entries }
                .groupBy({ it.key }, { it.value })
                .mapValues { (_, amounts) -> Amounts.round(amounts.total().multiply(sign.toBigDecimal())) }
        val order = pack.ledger(first.ledger).amountColumns
        val summary = request.kind in postings.summaryKinds
        val row =
            VatLedgerRow(
                number = 0,
                documentType = first.type,
                documentNumber = if (first.protocol) request.protocolNumber.orEmpty() else request.documentNumber,
                documentDate = documentDate(request, first),
                partnerId = partnerId(request).takeUnless { summary },
                partnerName = request.partner.name.takeUnless { summary },
                subject = request.subject.takeUnless { summary },
                operationKind = parts.firstNotNullOfOrNull { it.operationKind },
                amounts = sums.toList().sortedBy { order.indexOf(it.first) }.toMap(),
                taxEventDate = request.taxEventDate,
                expenseKind = request.expenseKind.takeIf { first.ledger == VatLedgerName.PURCHASES },
            )
        return VatPosting(
            ledger = first.ledger,
            row = pack.withTotals(first.ledger, row),
            period = periodOf(request, first).toString(),
            rules = rules.map { it.key },
            reasons = rules.map { it.reason },
            legalRefs = rules.map { it.legalRef }.distinct(),
            verify = rules.any { it.verify },
        )
    }

    private fun documentDate(
        request: VatPostingRequest,
        part: PostingPart,
    ): LocalDate? = if (part.protocol) request.protocolDate else request.documentDate

    /** The document of the request is our protocol, not the supplier's invoice. */
    private fun ownProtocol(request: VatPostingRequest): Boolean = request.kind == VatDocumentKind.PROTOCOL

    private fun hasProtocol(request: VatPostingRequest): Boolean =
        ownProtocol(request) || (!request.protocolNumber.isNullOrBlank() && request.protocolDate != null)

    private fun periodOf(
        request: VatPostingRequest,
        part: PostingPart,
    ): YearMonth {
        val event = request.taxEventDate ?: request.documentDate
        val date =
            when (part.rule.period) {
                VatPostingPeriod.DOCUMENT -> documentDate(request, part) ?: event
                VatPostingPeriod.INTRA_COMMUNITY ->
                    fifteenthAfter(event).let { if (early(request)) it else minOf(it, request.documentDate) }
            }
        return YearMonth.from(date)
    }

    /** The document is older than the tax event: most often an invoice for an advance, which does not make the tax chargeable. */
    private fun early(request: VatPostingRequest): Boolean = request.taxEventDate?.let { request.documentDate < it } == true

    private fun advanceReasons(
        request: VatPostingRequest,
        rules: List<VatPostingRule>,
    ): List<String> = listOf(ADVANCE_INVOICE).filter { early(request) && rules.any { it.period == VatPostingPeriod.INTRA_COMMUNITY } }

    private fun partnerId(request: VatPostingRequest): String? =
        listOf(request.partner.vatNumber, request.partner.identifier).firstOrNull { !it.isNullOrBlank() }?.trim()

    private fun partnerReasons(request: VatPostingRequest): List<String> =
        listOf(PARTNER_ID_MISSING).filter { request.kind !in postings.summaryKinds && partnerId(request) == null }

    private fun creditReasons(
        request: VatPostingRequest,
        rules: List<VatPostingRule>,
    ): List<String> {
        if (rules.none { rule -> rule.rows.any { it.credit != null } }) return emptyList()
        return listOfNotNull(
            CREDIT_DECISION.takeIf { request.credit == null && !excluded(request) },
            CREDIT_EXCEPTION.takeIf { excluded(request) && request.credit != VatCredit.NONE },
        )
    }

    /** Words of `vat-postings.yaml` and the person reasons the code itself gives. */
    companion object {
        const val BY_KIND = "BY_KIND"
        const val NONE = "none"
        private const val UNKNOWN = "UNKNOWN"
        private const val ZERO_RATE = "zero"
        private const val TAXED = "taxed"
        private const val PREFIX = 2
        private const val NO_RULE = "no_rule"
        private const val RATE_UNKNOWN = "rate_unknown"
        private const val VAT_MISMATCH = "vat_mismatch"
        private const val CREDIT_DECISION = "credit_decision"
        private const val CREDIT_EXCEPTION = "credit_exception"
        private const val PROTOCOL_NEEDED = "protocol_needed"
        private const val PARTNER_ID_MISSING = "partner_id_missing"
        private const val ADVANCE_INVOICE = "advance_invoice"
        private const val RECEIVED_INVOICE = "received_invoice_row"
        val PERSON_KEYS =
            listOf(NO_RULE, RATE_UNKNOWN, VAT_MISMATCH, CREDIT_DECISION, CREDIT_EXCEPTION, PROTOCOL_NEEDED, PARTNER_ID_MISSING) +
                ADVANCE_INVOICE + RECEIVED_INVOICE
    }
}
