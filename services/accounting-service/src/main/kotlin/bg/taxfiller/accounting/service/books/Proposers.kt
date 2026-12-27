package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.EntryDocument
import bg.taxfiller.accounting.model.books.EntryHeader
import bg.taxfiller.accounting.model.books.EntryOrigin
import bg.taxfiller.accounting.model.books.EntrySources
import bg.taxfiller.accounting.model.books.JournalEntry
import bg.taxfiller.accounting.model.books.JournalLine
import bg.taxfiller.accounting.model.books.LedgerRoles
import bg.taxfiller.accounting.model.books.ProposalRequest
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.payroll.PayrollRun
import bg.taxfiller.accounting.model.payroll.RunTotals
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.EntryStatus
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.VatEntry
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.repository.EntityRecordStore
import bg.taxfiller.accounting.repository.books.JournalStore
import bg.taxfiller.accounting.repository.vat.EntryStore
import bg.taxfiller.accounting.service.RecordSupport
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** A request for proposals, the company it is for and its chart; everything runs in the caller's transaction. */
data class ProposalTask(
    val caller: Caller,
    val home: BookHome,
    val request: ProposalRequest,
    val chart: Chart,
)

/** What came of one record: an [entry] to store as a draft, or why there is none. [then] runs once the draft is stored. */
data class Proposed(
    val ref: String,
    val entry: JournalEntry? = null,
    val skipped: String? = null,
    val then: (Stored<JournalEntry>) -> Unit = {},
) {
    companion object {
        fun skip(
            ref: String,
            reason: String,
        ) = Proposed(ref, skipped = reason)
    }
}

/** Makes drafts from the records of one source. */
interface Proposer {
    val source: String

    fun propose(task: ProposalTask): List<Proposed>
}

/** What a draft says beside its lines. */
data class DraftFacts(
    val day: LocalDate,
    val description: String,
    val origin: EntryOrigin,
    val document: EntryDocument? = null,
)

/** Puts the header on the lines of a proposal, the same way for every source. */
class DraftWriter(
    private val homes: BookHomes,
    private val journal: JournalStore,
) {
    fun entry(
        task: ProposalTask,
        facts: DraftFacts,
        lines: List<JournalLine>,
    ): JournalEntry {
        val day = task.request.entryDate ?: facts.day
        val header =
            EntryHeader(
                entryDate = day,
                description = facts.description,
                document = facts.document,
                source = task.request.source,
                origin = facts.origin,
                currency = homes.currencyOf(day, "entryDate"),
                createdBy = task.caller.sub,
            )
        return JournalEntry(header, lines)
    }

    /** Those of [refs] that have an entry of the task's source already. */
    fun made(
        task: ProposalTask,
        refs: Collection<String>,
    ): Set<String> = journal.made(task.home.firmId, task.home.entityId, task.request.source, refs)
}

/** What a ledger entry gives the rules: [amounts] by role, or the [problem] (a code of `texts.yaml`). */
private data class Booked(
    val amounts: Map<String, BigDecimal> = emptyMap(),
    val problem: String? = null,
    val partial: Boolean = false,
)

/** Drafts from the entries of the VAT ledgers: one each, dated as the document. */
class VatProposer(
    private val entries: EntryStore,
    private val periods: EntityRecordStore,
    private val periodRows: RecordRowMapper<VatPeriod>,
    private val rules: PostingRuleService,
    private val drafts: DraftWriter,
    private val homes: BookHomes,
) : Proposer {
    override val source = EntrySources.VAT_ENTRY

    override fun propose(task: ProposalTask): List<Proposed> {
        val found = read(task)
        val made = drafts.made(task, found.map { it.id.toString() })
        val months = found.map { it.data.periodId }.distinct().associateWith { periodOf(task, it) }
        return found.map { draft(task, it, months.getValue(it.data.periodId), it.id.toString() in made) }
    }

    private fun read(task: ProposalTask): List<Stored<VatEntry>> {
        val request = task.request
        val period = request.vatPeriodId
        if (period != null) {
            periodOf(task, period)
            return entries.ofPeriod(task.home.firmId, period, EntryStatus.READY)
        }
        if (request.refs.isEmpty()) throw ValidationFailedException("refs", "required")
        return request.refs.distinct().map { id ->
            entries.find(task.home.firmId, id)?.takeIf { it.entityId == task.home.entityId }
                ?: throw ValidationFailedException("refs", "not_found")
        }
    }

    private fun periodOf(
        task: ProposalTask,
        id: UUID,
    ): VatPeriod =
        periods
            .find(task.home.firmId, id)
            ?.takeIf { it.entityId == task.home.entityId }
            ?.let { periodRows.toModel(it).data }
            ?: throw ValidationFailedException("vatPeriodId", "not_found")

    private fun draft(
        task: ProposalTask,
        entry: Stored<VatEntry>,
        period: VatPeriod,
        made: Boolean,
    ): Proposed {
        val ref = entry.id.toString()
        val fields = entry.data.fields
        val booked = booked(task.home, fields, period.month.year)
        val rule = rules.choose(task.home, source, fields.ledger.key, task.request.rule)
        val problem =
            when {
                made -> "already_posted"
                entry.status != EntryStatus.READY -> "not_ready"
                !rule.enabled -> "rule_off"
                else -> booked.problem
            }
        if (problem != null) return Proposed.skip(ref, problem)
        val use = RuleUse(rule, task.chart, task.request.accounts, EntryPartner(fields.partnerId, fields.partnerName))
        val lines = RuleWriter.lines(use, booked.amounts)
        val reasons = RuleWriter.reasons(use, task.request.accounts) + own(booked)
        val facts =
            DraftFacts(
                day = dayOf(entry, period),
                description =
                    listOfNotNull(
                        fields.documentNumber.ifEmpty { null },
                        fields.subject,
                    ).joinToString(" ").ifEmpty { rule.rule.name.bg },
                origin = EntryOrigin(ref, entry.version, rule.rule.key, reasons),
                document = EntryDocument(fields.documentType, fields.documentNumber, fields.documentDate, entry.data.document?.id),
            )
        return Proposed(ref, drafts.entry(task, facts, lines))
    }

    /** The amounts of an entry by role, with partial credit split, or why there are none. */
    private fun booked(
        home: BookHome,
        fields: EntryFields,
        year: Int,
    ): Booked {
        val roles = rules.rules.rolesIn(year)?.let { if (fields.ledger == Ledger.SALES) it.sales else it.purchases }
        val sums = roles?.let { sums(it, fields.amounts) } ?: return Booked(problem = "column_not_covered")
        if (sums.values.all { it.signum() == 0 }) return Booked(problem = "no_amount")
        if ((sums[PartialCredit.ROLE] ?: BigDecimal.ZERO).signum() == 0) return Booked(sums)
        val coefficient = homes.coefficientOf(home, year) ?: return Booked(problem = "coefficient_missing")
        return Booked(PartialCredit.split(sums, coefficient), partial = true)
    }

    /** What each role holds, or null when a column with an amount has no role. */
    private fun sums(
        roles: Map<String, List<String>>,
        amounts: Map<String, BigDecimal>,
    ): Map<String, BigDecimal>? {
        val known = roles.values.flatten().toSet()
        if (amounts.any { it.value.signum() != 0 && it.key !in known }) return null
        return (roles - LedgerRoles.SILENT).mapValues { (_, columns) -> columns.sumOf { amounts[it] ?: BigDecimal.ZERO } }
    }

    private fun own(booked: Booked) =
        listOfNotNull(
            "partial_credit".takeIf { booked.partial },
            "self_charged".takeIf { (booked.amounts["self_vat"]?.signum() ?: 0) != 0 },
            "credit_note".takeIf { booked.amounts.values.any { it.signum() < 0 } },
        )

    /**
     * The document's day; the first day of the ledger month when the document is of a year with another currency (its
     * amounts are in the ledger's), the last when the document has no day.
     */
    private fun dayOf(
        entry: Stored<VatEntry>,
        period: VatPeriod,
    ): LocalDate {
        val day = entry.data.fields.documentDate ?: return period.month.atEndOfMonth()
        val same = homes.currencyOf(day, "refs") == homes.currencyOf(period.month.year, "refs")
        return if (same) day else period.month.atDay(1)
    }
}

/** One draft from a closed payroll month: sums over everyone, for people who may see payroll. */
class PayrollProposer(
    private val runs: EntityRecordStore,
    private val rows: RecordRowMapper<PayrollRun>,
    private val rules: PostingRuleService,
    private val drafts: DraftWriter,
    private val support: RecordSupport,
) : Proposer {
    override val source = EntrySources.PAYROLL_RUN

    override fun propose(task: ProposalTask): List<Proposed> {
        support.requireOnClient(task.caller, AccountingPermissions.PAYROLL_READ, task.home.clientId)
        if (task.request.refs.isEmpty()) throw ValidationFailedException("refs", "required")
        val made = drafts.made(task, task.request.refs.map { it.toString() })
        return task.request.refs.distinct().map { id ->
            val run =
                runs.find(task.home.firmId, id)?.takeIf { it.entityId == task.home.entityId }?.let(rows::toModel)
                    ?: throw ValidationFailedException("refs", "not_found")
            draft(task, run, id.toString() in made)
        }
    }

    private fun draft(
        task: ProposalTask,
        run: Stored<PayrollRun>,
        made: Boolean,
    ): Proposed {
        val ref = run.id.toString()
        val totals = run.data.computed?.totals
        val rule = rules.choose(task.home, source, null, task.request.rule)
        val problem =
            when {
                made -> "already_posted"
                run.status !in MonthStatus.DONE || totals == null -> "not_closed"
                !rule.enabled -> "rule_off"
                else -> null
            }
        if (problem != null || totals == null) return Proposed.skip(ref, problem ?: "not_closed")
        val use = RuleUse(rule, task.chart, task.request.accounts)
        val lines = RuleWriter.lines(use, amounts(totals))
        if (lines.isEmpty()) return Proposed.skip(ref, "no_amount")
        if (!BookRules.balanced(lines)) return Proposed.skip(ref, "unbalanced")
        val reasons = RuleWriter.reasons(use, task.request.accounts)
        val facts =
            DraftFacts(
                run.data.month.atEndOfMonth(),
                "${rule.rule.name.bg}, ${run.data.month}",
                EntryOrigin(ref, run.version, rule.rule.key, reasons),
            )
        return Proposed(ref, drafts.entry(task, facts, lines))
    }

    private fun amounts(totals: RunTotals): Map<String, BigDecimal> =
        mapOf(
            "gross" to totals.gross,
            "non_taxable" to totals.nonTaxable,
            "employer_contributions" to totals.employerContributions,
            // by the payslips: declaration 6 counts the tax in the month of the payment, which may be a later one
            "tax" to totals.tax,
            "deductions" to totals.deductions,
            "net" to totals.net,
        ) + totals.accounts.groupBy { "account_${it.account}" }.mapValues { (_, sums) -> sums.sumOf { it.amount } }
}
