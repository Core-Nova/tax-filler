package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ConsumerFacts
import bg.taxfiller.practice.model.ConsumerLine
import bg.taxfiller.practice.model.ConsumerMath
import bg.taxfiller.practice.model.ConsumerTerms
import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.model.LocalText
import bg.taxfiller.practice.model.PriceBasis
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import com.fasterxml.jackson.databind.JsonNode
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/**
 * What a proposal costs a private person (V44): the firm's fees are net (billing-service adds VAT to them on the invoice),
 * so a firm registered for VAT has it added here at the rate of the year the line starts `[verify]`; one that is not
 * charges none. Decimal, half up to cents per line; the total is one period of each line.
 */
class ConsumerPrices(
    private val store: RecordStore,
    private val catalogue: ServiceCatalogue,
    private val terms: ConsumerTerms,
) {
    fun facts(
        proposal: StoredRecord,
        trader: FirmLegalDetails,
        today: LocalDate,
    ): ConsumerFacts {
        val lines = proposal.data.path(ProposalRules.LINES).mapIndexed { i, line -> lineOf(proposal, i, line, trader, today) }
        val currency = lines.map { it.currency }.distinct().singleOrNull()
        val summed = currency != null && lines.none { it.basis == PriceBasis.METERED }
        return ConsumerFacts(
            trader = trader,
            lines = lines,
            totalGross = if (summed) lines.fold(BigDecimal.ZERO) { sum, l -> sum + l.gross } else null,
            currency = currency,
            withdrawalDays = terms.withdrawalDays,
            refundDays = terms.refundDays,
            expressRequest = ConsumerTexts.EXPRESS_REQUEST,
            acknowledgement = ConsumerTexts.ACKNOWLEDGEMENT,
            withdrawalStatement = ConsumerTexts.WITHDRAWAL,
            modelForm = ConsumerTexts.modelForm(trader),
        )
    }

    private fun lineOf(
        proposal: StoredRecord,
        index: Int,
        line: JsonNode,
        trader: FirmLegalDetails,
        today: LocalDate,
    ): ConsumerLine {
        val key = line.path(ProposalRules.SERVICE_KEY).asText()
        val service = catalogue.find(proposal.firmId, key)?.data
        val recurrence = service?.path(ServiceCatalogue.RECURRENCE)?.asText(null) ?: NONE
        val from = dateIn(line, ProposalRules.FROM)
        val net = BigDecimal(line.path(ProposalRules.FEE).path(AMOUNT).asText("0")).setScale(2)
        val rate = if (trader.vatRegistered == true) terms.vatRateOf((from ?: today).year) else null
        return ConsumerLine(
            index = index,
            serviceKey = key,
            name = service?.path(NAME)?.asText(null) ?: key,
            description = service?.path(DESCRIPTION)?.asText(null),
            entityName = entityName(proposal, uuidIn(line, ProposalRules.ENTITY_ID) ?: uuidIn(proposal.data, ProposalRules.ENTITY_ID)),
            from = from,
            to = dateIn(line, TO),
            period = line.path(PERIOD).asText(null),
            recurrence = recurrence,
            unit = FeeTerms.unitOf(line),
            basis = basisOf(line, recurrence),
            net = net,
            vatRate = rate,
            gross = ConsumerMath.gross(net, rate),
            currency = line.path(ProposalRules.FEE).path(CURRENCY).asText(),
            priceTerms = priceTerms(line, rate),
        )
    }

    private fun entityName(
        proposal: StoredRecord,
        id: UUID?,
    ): String? =
        id
            ?.let { store.reader.find(RecordTables.ENTITY, proposal.firmId, it) }
            ?.let(store.rows::toModel)
            ?.data
            ?.path(NAME)
            ?.asText(null)

    /** A line for one named period (the return of a year) is one piece of work, however often the service recurs. */
    private fun basisOf(
        line: JsonNode,
        recurrence: String,
    ): String =
        when {
            FeeTerms.isVariable(line) -> PriceBasis.METERED
            line.path(PERIOD).isTextual || recurrence == NONE || FeeTerms.unitOf(line) == ONE_OFF -> PriceBasis.BY_WORK
            else -> PriceBasis.BY_TIME
        }

    /** The percentage, the minimum and the document bands beside the fee, in words and with VAT; null when there are none. */
    private fun priceTerms(
        line: JsonNode,
        rate: BigDecimal?,
    ): LocalText? {
        val bg = mutableListOf<String>()
        val en = mutableListOf<String>()
        line.path(FeeTerms.PERCENT).takeIf { it.isTextual }?.let {
            val of = line.path(FeeTerms.PERCENT_OF).asText("")
            bg += "плюс ${it.asText()} % от $of, без ДДС".takeIf { rate != null } ?: "плюс ${it.asText()} % от $of"
            en += "plus ${it.asText()} % of $of, before VAT".takeIf { rate != null } ?: "plus ${it.asText()} % of $of"
        }
        line.path(FeeTerms.MINIMUM_FEE).takeIf { it.isObject }?.let {
            bg += "най-малко ${gross(it, rate)}"
            en += "at least ${gross(it, rate)}"
        }
        line.path(FeeTerms.DOCUMENT_BANDS).forEach {
            val upTo = it.path(FeeTerms.UP_TO).takeIf { n -> n.isInt }?.asInt()
            val fee = gross(it.path(FeeTerms.FEE), rate)
            bg += if (upTo != null) "до $upTo документа: $fee" else "над това: $fee"
            en += if (upTo != null) "up to $upTo documents: $fee" else "above that: $fee"
        }
        return if (bg.isEmpty()) null else LocalText(bg.joinToString("; "), en.joinToString("; "))
    }

    private fun gross(
        money: JsonNode,
        rate: BigDecimal?,
    ): String = "${ConsumerMath.gross(BigDecimal(money.path(AMOUNT).asText("0")), rate).toPlainString()} ${money.path(CURRENCY).asText()}"

    private companion object {
        const val NONE = "none"
        const val ONE_OFF = "one_off"
        const val NAME = "name"
        const val DESCRIPTION = "description"
        const val TO = "to"
        const val PERIOD = "period"
        const val AMOUNT = "amount"
        const val CURRENCY = "currency"
    }
}
