package bg.taxfiller.billing.service

import bg.taxfiller.billing.mapper.RecordRowMapper
import bg.taxfiller.billing.model.BearerTokenSource
import bg.taxfiller.billing.model.EngagementFees
import bg.taxfiller.billing.model.ExtraWorkKind
import bg.taxfiller.billing.model.FieldProblem
import bg.taxfiller.billing.model.FixedRates
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.InvoicePolicy
import bg.taxfiller.billing.model.LineAmounts
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.repository.InvoiceLinks
import bg.taxfiller.billing.repository.RecordReader
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.util.UUID

/** Where invoice lines come from: extra work records (and which drafts carry them) and engagements' fees in practice-service. */
data class LineSources(
    val reader: RecordReader,
    val rows: RecordRowMapper,
    val links: InvoiceLinks,
    val fees: EngagementFees,
    val tokens: BearerTokenSource,
)

/** The invoice a set of lines is for: which one ([invoiceId]), its firm and client group, period and currency. */
data class LineTarget(
    val invoiceId: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val period: String,
    val currency: String,
    /** Whether the firm is registered for VAT (null: not stated yet): decides the default rate and whether VAT is allowed. */
    val vatRegistered: Boolean? = null,
    /** The ground a firm that is not registered writes on its lines when they name none. */
    val noVatReason: String? = null,
)

/**
 * Builds an invoice's lines: a line names an engagement (without a unit price its fee and service are read from
 * practice-service as the caller), extra work of the same client group that is open and on no other draft, or is
 * written by hand. Each gets an id, a quantity (1), a VAT rate from the configured ones (0, and only 0, for a firm that
 * is not registered for VAT) and its amounts ([InvoiceMath]). A fee or extra work in the currency before the invoice's is
 * converted at the fixed rate ([FixedRates]); any other currency is refused. Problems name the line
 * (`lines[2].extraWorkId`), never a value.
 */
class InvoiceLines(
    private val sources: LineSources,
    private val policy: InvoicePolicy,
    private val json: ObjectMapper,
    private val rates: FixedRates,
) {
    /** The checked lines of [data] and the totals they give, written into [data]. */
    fun build(
        target: LineTarget,
        data: ObjectNode,
    ) {
        val lines = (data.get(InvoiceKind.LINES) as? ArrayNode) ?: json.createArrayNode()
        val built = json.createArrayNode()
        val amounts = mutableListOf<LineAmounts>()
        val seenWork = mutableSetOf<UUID>()
        lines.forEachIndexed { index, node ->
            val line = (node as ObjectNode).deepCopy()
            val work = uuidIn(line, EXTRA_WORK_ID)
            if (work != null && !seenWork.add(work)) throw ValidationFailedException("${at(index)}.$EXTRA_WORK_ID", "duplicate")
            fill(target, index, line)
            amounts += priced(target, index, line)
            built.add(line)
        }
        data.set<JsonNode>(InvoiceKind.LINES, built)
        val total = InvoiceMath.total(amounts)
        data.set<JsonNode>(InvoiceKind.NET, money(total.net, target.currency))
        data.set<JsonNode>(InvoiceKind.VAT, money(total.vat, target.currency))
        data.set<JsonNode>(InvoiceKind.TOTAL, money(total.total, target.currency))
    }

    /** An amount and its currency as the contract's `Money`. */
    fun money(
        amount: BigDecimal,
        currency: String,
    ): ObjectNode = json.createObjectNode().put(AMOUNT, InvoiceMath.text(amount)).put(CURRENCY, currency)

    private fun fill(
        target: LineTarget,
        index: Int,
        line: ObjectNode,
    ) {
        line.remove(listOf(InvoiceKind.ORIGINAL, CREDITED_LINE_ID))
        if (uuidIn(line, ID) == null) line.put(ID, UUID.randomUUID().toString())
        val work = uuidIn(line, EXTRA_WORK_ID)
        val engagement = uuidIn(line, ENGAGEMENT_ID)
        if (work != null && engagement != null) throw ValidationFailedException(at(index), "one_source")
        if (engagement == null) line.remove(SERVICE_KEY)
        when {
            work != null -> fromExtraWork(target, index, line, work)
            engagement != null && !line.has(UNIT_PRICE) -> fromEngagement(target, index, line, engagement)
        }
        if (!line.has(QUANTITY)) line.put(QUANTITY, "1")
        val missing =
            listOf(DESCRIPTION, UNIT_PRICE)
                .filterNot { line.path(it).isTextual && line.path(it).asText().isNotBlank() }
                .map { FieldProblem("${at(index)}.$it", "required") }
        if (missing.isNotEmpty()) throw ValidationFailedException(missing)
    }

    private fun fromExtraWork(
        target: LineTarget,
        index: Int,
        line: ObjectNode,
        workId: UUID,
    ) {
        val field = "${at(index)}.$EXTRA_WORK_ID"
        val work =
            sources.reader
                .find(ExtraWorkKind.table, target.firmId, workId)
                ?.let(sources.rows::toModel)
                ?.takeIf { it.clientId == target.clientId } ?: throw ValidationFailedException(field, "not_found")
        if (work.status != ExtraWorkKind.OPEN) throw ValidationFailedException(field, "not_open")
        if (sources.links.draftsCarrying(target.firmId, workId, target.invoiceId).isNotEmpty()) {
            throw ValidationFailedException(field, "on_invoice")
        }
        val amount = work.data.path(ExtraWorkKind.AMOUNT)
        val price =
            rates.convert(decimalIn(amount, AMOUNT), amount.path(CURRENCY).asText(), target.currency)
                ?: throw ValidationFailedException(field, "wrong_currency")
        if (!line.has(DESCRIPTION)) line.put(DESCRIPTION, work.data.path(ExtraWorkKind.DESCRIPTION).asText())
        if (!line.has(UNIT_PRICE)) line.put(UNIT_PRICE, InvoiceMath.text(price))
    }

    private fun fromEngagement(
        target: LineTarget,
        index: Int,
        line: ObjectNode,
        engagementId: UUID,
    ) {
        val field = "${at(index)}.$ENGAGEMENT_ID"
        val fee = sources.fees.feeOf(engagementId, sources.tokens.current()) ?: throw ValidationFailedException(field, "not_found")
        val price = rates.convert(fee.amount, fee.currency, target.currency) ?: throw ValidationFailedException(field, "wrong_currency")
        line.put(UNIT_PRICE, InvoiceMath.text(price))
        fee.serviceKey?.let { line.put(SERVICE_KEY, it) }
        if (!line.has(DESCRIPTION)) line.put(DESCRIPTION, listOfNotNull(fee.serviceKey, target.period).joinToString(" "))
    }

    /** The line's VAT rate (the firm's default when it names none), the ground when it is 0, and the amounts, written into it. */
    private fun priced(
        target: LineTarget,
        index: Int,
        line: ObjectNode,
    ): LineAmounts {
        val rate = rateOf(target, index, line)
        val reason = line.path(NO_VAT_REASON).asText("").trim()
        when {
            rate.signum() != 0 -> line.remove(NO_VAT_REASON)
            reason.isNotEmpty() -> line.put(NO_VAT_REASON, reason)
            target.vatRegistered == false && target.noVatReason != null -> line.put(NO_VAT_REASON, target.noVatReason)
            else -> line.remove(NO_VAT_REASON)
        }
        val amounts = InvoiceMath.line(BigDecimal(line.path(QUANTITY).asText()), BigDecimal(line.path(UNIT_PRICE).asText()), rate)
        line.put(VAT_RATE, rate.stripTrailingZeros().toPlainString())
        line.put(UNIT_PRICE, InvoiceMath.text(BigDecimal(line.path(UNIT_PRICE).asText())))
        line.put(NET, InvoiceMath.text(amounts.net))
        line.put(VAT, InvoiceMath.text(amounts.vat))
        line.put(TOTAL, InvoiceMath.text(amounts.total))
        return amounts
    }

    private fun rateOf(
        target: LineTarget,
        index: Int,
        line: ObjectNode,
    ): BigDecimal {
        val field = "${at(index)}.$VAT_RATE"
        val asked = line.path(VAT_RATE).takeIf { it.isTextual }?.let { BigDecimal(it.asText()) }
        if (target.vatRegistered == false) {
            if (asked != null && asked.signum() != 0) throw ValidationFailedException(field, "vat_not_registered")
            return BigDecimal.ZERO
        }
        return policy.rateOf(asked ?: policy.defaultVatRate) ?: throw ValidationFailedException(field, "unknown_rate")
    }

    private fun at(index: Int): String = "${InvoiceKind.LINES}[$index]"

    companion object {
        const val ID = "id"
        const val DESCRIPTION = "description"
        const val QUANTITY = "quantity"
        const val UNIT_PRICE = "unitPrice"
        const val VAT_RATE = "vatRate"
        const val NO_VAT_REASON = "noVatReason"

        /** On a credit note's line: the line of the credited document it takes back. */
        const val CREDITED_LINE_ID = "creditedLineId"
        const val ENGAGEMENT_ID = "engagementId"
        const val EXTRA_WORK_ID = "extraWorkId"
        const val JOB_ID = "jobId"
        const val SERVICE_KEY = "serviceKey"
        const val NET = "net"
        const val VAT = "vat"
        const val TOTAL = "total"
        const val AMOUNT = "amount"
        const val CURRENCY = "currency"
    }
}
