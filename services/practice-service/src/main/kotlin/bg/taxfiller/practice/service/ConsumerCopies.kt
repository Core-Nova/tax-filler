package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.ConsumerContract
import bg.taxfiller.practice.model.ConsumerFacts
import bg.taxfiller.practice.model.ConsumerView
import bg.taxfiller.practice.model.ConsumerWithdrawal
import bg.taxfiller.practice.model.PriceBasis
import bg.taxfiller.practice.model.SettledLine
import bg.taxfiller.practice.model.StoredRecord
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * The confirmation a consumer keeps (V44, ЗЗП чл. 49, ал. 8-9 and 52а, ал. 5 `[verify]`): the accepted proposal, the
 * information shown, the statements made and, after a withdrawal, its receipt; Bulgarian and English side by side.
 */
object ConsumerCopies {
    private const val LINE = "----------"

    /** No name in it: a file name ends up in places its content does not. */
    fun fileName(
        concludedAt: Instant,
        zone: ZoneId,
    ): String = "dogovor-${LocalDate.ofInstant(concludedAt, zone)}.txt"

    fun document(
        proposal: StoredRecord,
        view: ConsumerView,
        signerName: String?,
    ): String {
        val contract = view.contract!!
        val information = view.information
        return listOfNotNull(
            "ПОТВЪРЖДЕНИЕ НА ДОГОВОР / CONFIRMATION OF CONTRACT",
            accepted(proposal, contract, signerName),
            LINE,
            proposal.data.path(ProposalRules.LETTER).asText(),
            LINE,
            information.text.bg,
            LINE,
            information.text.en,
            LINE,
            statements(information.facts, view),
            contract.withdrawal?.let { receipt(information.facts, it, view.refundBy) },
        ).joinToString("\n\n") + "\n"
    }

    private fun accepted(
        proposal: StoredRecord,
        contract: ConsumerContract,
        signerName: String?,
    ): String =
        listOfNotNull(
            "Предложение / Proposal: ${proposal.data.path("title").asText()}",
            "Сключен на (UTC) / Concluded on (UTC): ${contract.concludedAt}",
            signerName?.let { "Приет от / Accepted by: $it" },
            "SHA-256 на приетото предложение / of the accepted proposal: ${proposal.data.path(ProposalRules.CONTENT_HASH).asText()}",
        ).joinToString("\n")

    private fun statements(
        facts: ConsumerFacts,
        view: ConsumerView,
    ): String {
        val early = view.contract!!.earlyStart
        val start =
            if (early == null) {
                "Работата започва след края на срока за отказ. / The work starts after the withdrawal period has ended."
            } else {
                "Вие заявихте / You stated:\n- ${facts.expressRequest.text.bg} (${early.requestVersion})\n- " +
                    "${facts.acknowledgement.text.bg} " +
                    "(${early.acknowledgementVersion})\n- ${facts.expressRequest.text.en}\n- ${facts.acknowledgement.text.en}"
            }
        return "$start\nПоследен ден за отказ / Last day to withdraw: ${view.lastDay}"
    }

    private fun receipt(
        facts: ConsumerFacts,
        withdrawal: ConsumerWithdrawal,
        refundBy: LocalDate?,
    ): String {
        val names = facts.lines.associate { it.index to "${it.name}, ${it.currency}" }
        return listOf(
            LINE,
            "ПОТВЪРЖДЕНИЕ ЗА ПОЛУЧЕН ОТКАЗ / RECEIPT OF WITHDRAWAL",
            "Получен на (UTC) / Received on (UTC): ${withdrawal.receivedAt}",
            "${facts.withdrawalStatement.text.bg}\n${facts.withdrawalStatement.text.en} (${withdrawal.statementVersion})",
            "Име / Name: ${withdrawal.consumerName}",
            "Дължите за изпълненото / You owe for what was performed:\n" +
                withdrawal.lines.joinToString("\n") { "- ${names[it.index]}: ${owed(it)}" },
            "Платеното над това се връща до / What you paid above that is returned by: $refundBy",
        ).joinToString("\n")
    }

    private fun owed(line: SettledLine): String =
        when {
            line.payable != null -> "${line.payable.toPlainString()} / ${line.price.toPlainString()}"
            line.basis == PriceBasis.METERED -> "по договорената цена за извършеното / at the agreed price for what was done"
            else -> "кантората ще посочи извършеното / the firm will say what was done"
        }
}
