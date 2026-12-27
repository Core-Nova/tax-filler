package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.model.PostingAccountMissingException
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.EffectiveRule
import bg.taxfiller.accounting.model.books.JournalLine
import bg.taxfiller.accounting.model.books.RuleLine
import bg.taxfiller.accounting.model.books.Side
import java.math.BigDecimal
import java.util.UUID

/** Who a document is with, for the lines a rule marks with `partner`. */
data class EntryPartner(
    val id: String?,
    val name: String?,
)

/** A rule about to write an entry: the company's chart, and the accounts named for this time by the record or the caller. */
data class RuleUse(
    val rule: EffectiveRule,
    val chart: Chart,
    val given: Map<String, UUID>,
    val partner: EntryPartner? = null,
)

/** Turns amounts into lines as a rule says. */
object RuleWriter {
    /** The lines whose sums of [amounts] are not nothing; one under zero stands on the other side. */
    fun lines(
        use: RuleUse,
        amounts: Map<String, BigDecimal>,
    ): List<JournalLine> =
        use.rule.rule.lines.mapNotNull { line ->
            val sum = line.amounts.sumOf { amounts[it] ?: BigDecimal.ZERO }
            if (sum.signum() == 0) null else write(use, line, BookRules.money(sum))
        }

    private fun write(
        use: RuleUse,
        line: RuleLine,
        sum: BigDecimal,
    ): JournalLine {
        val partner = use.partner?.takeIf { line.partner }
        val debit = (line.side == Side.DEBIT) == (sum.signum() > 0)
        return JournalLine(
            accountId = account(use, line),
            debit = if (debit) sum.abs() else NOTHING,
            credit = if (debit) NOTHING else sum.abs(),
            partnerId = partner?.id,
            partnerName = partner?.name,
        )
    }

    /** The account of [line]: named for this time, the company's own, or the usual one. */
    fun account(
        use: RuleUse,
        line: RuleLine,
    ): UUID {
        use.given[line.key]?.let { return it }
        val code = use.rule.accountOf(line) ?: throw ValidationFailedException("accounts.${line.key}", "required")
        return use.chart.active(code)?.id ?: throw PostingAccountMissingException(code)
    }

    /** Why the entry of [use] is as it is: codes of `texts.yaml`. */
    fun reasons(
        use: RuleUse,
        asked: Map<String, UUID>,
    ): List<String> =
        listOfNotNull(
            "rule_unconfirmed".takeIf { use.rule.rule.verify },
            "company_accounts".takeIf {
                use.rule.override
                    ?.accounts
                    ?.isNotEmpty() == true
            },
            "account_chosen".takeIf { asked.isNotEmpty() },
        )

    private val NOTHING = BigDecimal("0.00")
}
