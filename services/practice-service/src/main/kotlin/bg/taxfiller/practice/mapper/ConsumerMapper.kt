package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.ConsumerBlockBody
import bg.taxfiller.practice.dto.ConsumerContractBody
import bg.taxfiller.practice.dto.ConsumerContractCopyBody
import bg.taxfiller.practice.dto.ConsumerLineBody
import bg.taxfiller.practice.dto.ConsumerStatementBody
import bg.taxfiller.practice.dto.ConsumerTraderBody
import bg.taxfiller.practice.dto.ConsumerWithdrawalBody
import bg.taxfiller.practice.dto.ConsumerWithdrawalLineBody
import bg.taxfiller.practice.dto.LocalTextBody
import bg.taxfiller.practice.dto.MoneyData
import bg.taxfiller.practice.dto.SettleWithdrawalRequest
import bg.taxfiller.practice.model.ConsumerContract
import bg.taxfiller.practice.model.ConsumerCopy
import bg.taxfiller.practice.model.ConsumerFacts
import bg.taxfiller.practice.model.ConsumerLine
import bg.taxfiller.practice.model.ConsumerStatement
import bg.taxfiller.practice.model.ConsumerView
import bg.taxfiller.practice.model.ConsumerWithdrawal
import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.model.LocalText
import bg.taxfiller.practice.model.ValidationFailedException
import java.math.BigDecimal
import java.time.LocalDate

/** A consumer's information and contract (V44) to their contract shapes. */
object ConsumerMapper {
    /** [forFirm] false (the portal): `started` says only that the work may have started; a hold inside the firm is not shown (V47). */
    fun block(
        view: ConsumerView,
        forFirm: Boolean = false,
    ): ConsumerBlockBody {
        val facts = view.information.facts
        return ConsumerBlockBody(
            informationVersion = view.information.version,
            informationHash = view.information.hash,
            text = text(view.information.text),
            trader = trader(facts.trader),
            lines = facts.lines.map(::line),
            total = facts.totalGross?.let { money(it, facts.currency) },
            withdrawalDays = facts.withdrawalDays,
            refundDays = facts.refundDays,
            expressRequest = statement(facts.expressRequest),
            withdrawalAcknowledgement = statement(facts.acknowledgement),
            withdrawalStatement = statement(facts.withdrawalStatement),
            modelForm = text(facts.modelForm),
            contract = view.contract?.let { contract(it, view, forFirm) },
        )
    }

    fun copy(copy: ConsumerCopy): ConsumerContractCopyBody =
        ConsumerContractCopyBody(copy.proposalId, copy.fileName, "text/plain; charset=utf-8", copy.document)

    /** The percentages by line index; the same line twice is 400 `duplicate`. */
    fun performed(request: SettleWithdrawalRequest): Map<Int, BigDecimal> {
        val lines = request.lines.orEmpty()
        val twice = lines.groupingBy { it.index }.eachCount().filterValues { it > 1 }
        if (twice.isNotEmpty()) throw ValidationFailedException("lines[${twice.keys.first()}]", "duplicate")
        return lines.associate { it.index!! to BigDecimal(it.performedPercent!!) }
    }

    private fun contract(
        contract: ConsumerContract,
        view: ConsumerView,
        forFirm: Boolean,
    ): ConsumerContractBody =
        ConsumerContractBody(
            concludedAt = contract.concludedAt,
            withdrawalEndsAt = contract.withdrawalEndsAt,
            lastDay = view.lastDay!!,
            earlyStart = contract.earlyStart != null,
            startsAt = contract.startsAt,
            started = if (forFirm) contract.startedAt != null else view.mayHaveStarted,
            canWithdraw = view.canWithdraw,
            withdrawal = contract.withdrawal?.let { withdrawal(it, view.refundBy!!, view.information.facts) },
        )

    private fun withdrawal(
        withdrawal: ConsumerWithdrawal,
        refundBy: LocalDate,
        facts: ConsumerFacts,
    ): ConsumerWithdrawalBody {
        val currencies = facts.lines.associate { it.index to it.currency }
        val payable = withdrawal.payable.takeIf { facts.currency != null }
        val notOwed = withdrawal.notOwed.takeIf { facts.currency != null }
        return ConsumerWithdrawalBody(
            receivedAt = withdrawal.receivedAt,
            statementVersion = withdrawal.statementVersion,
            consumerName = withdrawal.consumerName,
            lines =
                withdrawal.lines.map {
                    val currency = currencies[it.index]
                    val percent = it.performedPercent?.toPlainString()
                    ConsumerWithdrawalLineBody(
                        it.index,
                        it.basis,
                        money(it.price, currency),
                        percent,
                        it.payable?.let { p ->
                            money(p, currency)
                        },
                    )
                },
            payable = payable?.let { money(it, facts.currency) },
            notOwed = notOwed?.let { money(it, facts.currency) },
            refundBy = refundBy,
            settled = withdrawal.settledAt != null,
        )
    }

    fun trader(details: FirmLegalDetails): ConsumerTraderBody =
        ConsumerTraderBody(
            name = details.name.orEmpty(),
            seat = details.seat.orEmpty(),
            address = details.address.orEmpty(),
            phone = details.phone.orEmpty(),
            email = details.email.orEmpty(),
            registerEntry = details.registerEntry.orEmpty(),
            vatRegistered = details.vatRegistered == true,
            vatNumber = details.vatNumber,
        )

    private fun line(line: ConsumerLine): ConsumerLineBody =
        ConsumerLineBody(
            index = line.index,
            serviceKey = line.serviceKey,
            name = line.name,
            description = line.description,
            entityName = line.entityName,
            from = line.from,
            to = line.to,
            period = line.period,
            recurrence = line.recurrence,
            basis = line.basis,
            price = money(line.gross, line.currency),
            vatRate = line.vatRate?.stripTrailingZeros()?.toPlainString(),
            priceTerms = line.priceTerms?.let(::text),
        )

    private fun statement(statement: ConsumerStatement): ConsumerStatementBody =
        ConsumerStatementBody(statement.version, statement.text.bg, statement.text.en)

    private fun text(text: LocalText): LocalTextBody = LocalTextBody(text.bg, text.en)

    private fun money(
        amount: BigDecimal,
        currency: String?,
    ): MoneyData = MoneyData(amount.setScale(2).toPlainString(), currency)
}
