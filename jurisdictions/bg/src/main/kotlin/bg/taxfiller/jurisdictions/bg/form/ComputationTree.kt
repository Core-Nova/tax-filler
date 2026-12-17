package bg.taxfiller.jurisdictions.bg.form

import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.Discount
import bg.taxfiller.jurisdictions.bg.model.Equalisation
import bg.taxfiller.jurisdictions.bg.model.Income
import bg.taxfiller.jurisdictions.bg.model.IncomeCategory
import bg.taxfiller.jurisdictions.bg.model.InsurableLimit
import bg.taxfiller.jurisdictions.bg.model.PartI
import bg.taxfiller.jurisdictions.bg.model.Relief
import bg.taxfiller.jurisdictions.bg.model.ReliefDocument
import bg.taxfiller.jurisdictions.bg.model.SecuritiesRow
import bg.taxfiller.jurisdictions.bg.model.SecuritiesTable
import bg.taxfiller.jurisdictions.bg.model.TaxResult
import bg.taxfiller.jurisdictions.bg.model.Transfer
import bg.taxfiller.jurisdictions.bg.model.TransferKind
import java.math.BigDecimal

/**
 * The computation as plain maps and lists, the only thing a form path can read. Fields are listed one
 * by one (no reflection), so a path can reach exactly what is named here and nothing else.
 */
object ComputationTree {
    /**
     * ISO 4217 "no currency": the prototype only shapes the paths a form may read, so it names no real currency; every
     * real computation carries its pack's (CY06).
     */
    private const val PROTOTYPE_CURRENCY = "XXX"

    fun of(c: Computation): Map<String, Any?> =
        mapOf(
            "totalBase" to c.totalBase,
            "taxableBase" to c.taxableBase,
            "incomes" to c.incomes.map { income(it) },
            "transfers" to c.transfers.map { transfer(it) },
            "appendix5" to appendix5(c),
            // a list of none or one, so a row reads zero (and has no refs) when the person is not self-insured
            "equalisation" to listOfNotNull(c.equalisation).map { equalisation(it) },
            "reliefs" to c.reliefs.map { relief(it) },
            "totalReliefs" to c.totalReliefs,
            "appendix3" to appendix3(c),
            "tax" to tax(c.tax),
        )

    private fun income(i: Income): Map<String, Any?> =
        mapOf(
            "id" to i.id,
            "category" to i.category.name,
            "appendix" to i.appendix,
            "refs" to i.refs,
            "gross" to i.gross,
            "statutoryExpenses" to i.statutoryExpenses,
            "contributions" to i.contributions,
            "taxable" to i.taxable,
            "taxWithheld" to i.taxWithheld,
            "advancePaid" to i.advancePaid,
            "code" to i.code,
            "expenseRate" to i.expenseRate,
            "payerEik" to i.payerEik,
            "payerName" to i.payerName,
        )

    private fun transfer(t: Transfer): Map<String, Any?> =
        mapOf(
            "id" to t.id,
            "kind" to t.kind.name,
            "refs" to t.refs,
            "proceeds" to t.proceeds,
            "cost" to t.cost,
            "gain" to t.gain,
            "exemptGain" to t.exemptGain,
            "code" to t.code,
        )

    /**
     * Appendix 5 Part I. `table1`: the taxed property sales, one element each (columns 3 to 9; `received` is 0 unless the
     * price is paid in instalments, code 502). `table2`: one element per code of the taxed lots (columns 3 to 6);
     * `table2Total`: a list of none or one with rows 4 to 7, so its rows read zero when no lot was taxed.
     */
    private fun appendix5(c: Computation): Map<String, Any?> {
        val zero = BigDecimal.ZERO
        val taxedProperties = c.transfers.filter { it.kind == TransferKind.REAL_ESTATE && it.exemption == null }
        val table = listOfNotNull(c.securities)
        return mapOf(
            "table1" to
                taxedProperties.map {
                    mapOf(
                        "code" to it.code,
                        "refs" to it.refs,
                        "price" to it.proceeds,
                        "cost" to it.cost,
                        "difference" to it.gain.max(zero),
                        "expenses" to (it.statutoryExpenses ?: zero),
                        "received" to (it.received ?: zero),
                        "taxable" to (it.taxable ?: zero),
                    )
                },
            "table2" to
                table.flatMap { it.rows }.map {
                    mapOf(
                        "code" to it.code,
                        "refs" to it.refs,
                        "proceeds" to it.proceeds,
                        "cost" to it.cost,
                        "gains" to it.gains,
                        "losses" to it.losses,
                    )
                },
            "table2Total" to
                table.map {
                    mapOf(
                        "refs" to it.refs,
                        "proceeds" to it.rows.fold(zero) { acc, r -> acc + r.proceeds },
                        "cost" to it.rows.fold(zero) { acc, r -> acc + r.cost },
                        "gains" to it.gains,
                        "losses" to it.losses,
                        "net" to it.net,
                        "expenses" to it.expenses,
                        "taxable" to it.taxable,
                    )
                },
        )
    }

    private fun equalisation(e: Equalisation): Map<String, Any?> =
        mapOf(
            "refs" to e.refs,
            "activityIncome" to e.activityIncome,
            "insurableIncome" to e.insurableIncome,
            "pensionDue" to e.pensionDue,
            "healthDue" to e.healthDue,
            "contributionsDue" to e.contributionsDue,
            "advancePaid" to e.advancePaid,
            "balance" to e.balance,
        )

    /**
     * Appendix 3 Part I rows that are sums of the freelance incomes (row numbers of the 2017 edition, [verify]):
     * `income` is row 7, income after statutory expenses and before contributions; `finalContributions` is row 9,
     * the positive balance of the yearly equalisation (contributions due less the advance paid, as the statement
     * образец 2004 gives it); `advanceContributions` is row 8, every other contribution that reduced the base
     * (withheld by payers, advance paid by the person, and the part of the yearly total the advance covers). So
     * row 8 + row 9 equal what the engine took off the freelance incomes, and row 7 - row 8 - row 9 is the base.
     */
    private fun appendix3(c: Computation): Map<String, Any?> {
        val freelance = c.incomes.filter { it.category == IncomeCategory.FREELANCE }
        val income = freelance.fold(BigDecimal.ZERO) { acc, i -> acc + i.gross - i.statutoryExpenses }
        val deducted = freelance.fold(BigDecimal.ZERO) { acc, i -> acc + i.contributions }
        val final = (c.equalisation?.balance ?: BigDecimal.ZERO).max(BigDecimal.ZERO).min(deducted)
        return mapOf(
            "income" to income,
            "advanceContributions" to deducted - final,
            "finalContributions" to final,
            "payers" to payers(freelance),
            "others" to others(freelance),
        )
    }

    /**
     * Part I: the payers that gave a document (EIK known), one element per payer and income code, with the gross of all
     * their incomes of that code. The form model picks the codes Part I lists (304 and 307 in 2026).
     */
    private fun payers(freelance: List<Income>): List<Map<String, Any?>> =
        freelance
            .filter { it.payerEik != null && it.code != null }
            .groupBy { it.payerEik to it.code }
            .map { (key, list) ->
                mapOf(
                    "eik" to key.first,
                    "name" to list.firstNotNullOfOrNull { it.payerName },
                    "code" to key.second,
                    "gross" to list.fold(BigDecimal.ZERO) { acc, i -> acc + i.gross },
                    "refs" to list.flatMap { it.refs }.distinct(),
                )
            }

    /** Part I totals of the incomes with a code and no payer document (private people, clients abroad), per code. */
    private fun others(freelance: List<Income>): List<Map<String, Any?>> =
        freelance
            .filter { it.payerEik == null && it.code != null }
            .groupBy { it.code }
            .map { (code, list) ->
                mapOf("code" to code, "gross" to list.fold(BigDecimal.ZERO) { acc, i -> acc + i.gross }, "refs" to list.flatMap { it.refs })
            }

    private fun relief(r: Relief): Map<String, Any?> =
        mapOf(
            "key" to r.key,
            "article" to r.article,
            "claimed" to r.claimed,
            "allowed" to r.allowed,
            "alreadyApplied" to r.alreadyApplied,
            // what this return claims: the part the employer did not already apply
            "inReturn" to (r.allowed - r.alreadyApplied).max(BigDecimal.ZERO),
            "refs" to r.refs,
            // the documents behind the claim (Appendix 10 Part V and Part VIII т. 6), one element each with its own refs
            "documents" to r.documents.map { mapOf("id" to it.id, "refs" to it.refs, "amount" to it.amount) },
            // children reliefs: Appendix 10 Part VI row 4 / Part VII row 3, and what is left for the other parent (zero when none)
            "usedByOther" to (r.usedByOther ?: BigDecimal.ZERO),
            "remainder" to (r.remainder ?: BigDecimal.ZERO),
        )

    private fun tax(t: TaxResult): Map<String, Any?> =
        mapOf(
            "rate" to t.rate,
            "due" to t.due,
            "withheld" to t.withheld,
            "advancePaid" to t.advancePaid,
            "credits" to t.credits,
            "afterDeductions" to t.afterDeductions,
            "result" to t.result,
            "discount" to
                mapOf("eligible" to t.discount.eligible, "amount" to t.discount.amount, "toPayAfter" to t.discount.toPayAfter),
        )

    /** Values a filter on a field may name, where the set is closed; other filter values are not checked at load. */
    val closedFilterValues: Map<String, Set<String>> =
        mapOf(
            "category" to IncomeCategory.entries.map { it.name }.toSet(),
            "kind" to TransferKind.entries.map { it.name }.toSet(),
        )

    private fun prototypeTransfer(zero: BigDecimal) =
        Transfer(
            id = "proto",
            kind = TransferKind.REAL_ESTATE,
            refs = listOf("item:proto"),
            proceeds = zero,
            cost = zero,
            gain = zero,
            exemptGain = zero,
            exemption = null,
            code = "0",
            statutoryExpenses = zero,
            received = zero,
            taxable = zero,
        )

    private fun prototypeSecurities(zero: BigDecimal): SecuritiesTable {
        val refs = listOf("item:proto")
        return SecuritiesTable(listOf(SecuritiesRow("0", zero, zero, zero, zero, refs)), zero, zero, zero, zero, zero, refs)
    }

    private fun prototypeEqualisation(zero: BigDecimal) =
        Equalisation(
            months = emptyList(),
            activityIncome = zero,
            employmentIncome = zero,
            minimumTotal = zero,
            maximumTotal = zero,
            insurableIncome = zero,
            limit = InsurableLimit.NONE,
            pensionDue = zero,
            healthDue = zero,
            contributionsDue = zero,
            advancePaid = zero,
            balance = zero,
            refs = listOf("answer:prototype"),
        )

    /**
     * A computation with one element in every list (one income per category, one relief), used to check
     * that every path of a form model names fields that exist and money where money is expected.
     */
    fun prototype(): Map<String, Any?> {
        val zero = BigDecimal.ZERO
        val incomes =
            IncomeCategory.entries.map {
                Income(
                    "proto-${it.name}",
                    it,
                    "0",
                    listOf("income:proto"),
                    zero,
                    zero,
                    zero,
                    zero,
                    zero,
                    zero,
                    code = "0",
                    expenseRate = "0",
                )
            } +
                Income(
                    "proto-payer",
                    IncomeCategory.FREELANCE,
                    "0",
                    listOf("item:proto"),
                    zero,
                    zero,
                    zero,
                    zero,
                    zero,
                    zero,
                    code = "0",
                    expenseRate = "0",
                    payerEik = "0",
                    payerName = "proto",
                )
        val computation =
            Computation(
                taxYear = 0,
                currency = PROTOTYPE_CURRENCY,
                packVersion = "prototype",
                incomes = incomes,
                transfers = listOf(prototypeTransfer(zero)),
                securities = prototypeSecurities(zero),
                totalBase = zero,
                reliefs =
                    listOf(
                        Relief(
                            "prototype",
                            "-",
                            zero,
                            zero,
                            zero,
                            listOf("answer:prototype"),
                            listOf(ReliefDocument("proto", listOf("item:proto"), "0", "2026-01-01", "0", zero)),
                        ),
                    ),
                totalReliefs = zero,
                taxableBase = zero,
                tax = TaxResult("0", zero, zero, zero, zero, zero, zero, Discount(false, zero, zero)),
                equalisation = prototypeEqualisation(zero),
                partI = PartI(false),
                formRows = emptyList(),
                appendices = emptyList(),
                attachments = emptyList(),
                steps = emptyList(),
                issues = emptyList(),
                verify = emptyList(),
            )
        return of(computation)
    }
}
