package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.AssetPlans
import bg.taxfiller.accounting.model.books.AssetStatus
import bg.taxfiller.accounting.model.books.AssetTaxCap
import bg.taxfiller.accounting.model.books.AssetTaxCaps
import bg.taxfiller.accounting.model.books.AssetTaxRules
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.EntryOrigin
import bg.taxfiller.accounting.model.books.EntrySources
import bg.taxfiller.accounting.model.books.FixedAsset
import bg.taxfiller.accounting.model.books.JournalLine
import bg.taxfiller.accounting.model.books.TaxPlan
import bg.taxfiller.accounting.model.books.YearDepreciation
import bg.taxfiller.accounting.repository.books.AssetStore
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.records.AbsenceCover
import java.math.BigDecimal
import java.time.YearMonth
import java.util.UUID

/** The assets of a company with what their plans say and what of it is in the books. */
class AssetBook(
    private val assets: AssetStore,
    private val rows: RecordRowMapper<FixedAsset>,
    private val caps: AssetTaxCaps,
) {
    fun of(home: BookHome): List<Stored<FixedAsset>> = assets.ofEntity(home.firmId, home.entityId).map(rows::toModel)

    /** The highest tax rates of [years]; asks tax-engine, so never inside a transaction. */
    fun rates(years: IntRange): AssetTaxRules = caps.of(years)

    /** Depreciation in entries that were not taken back, with what was depreciated before the books were kept here. */
    fun booked(
        firmId: UUID,
        list: List<Stored<FixedAsset>>,
    ): Map<UUID, BigDecimal> {
        val inBooks = assets.booked(firmId, list.map { it.id })
        return list.associate { it.id to (inBooks[it.id] ?: BigDecimal.ZERO) + it.data.depreciatedBefore }
    }

    /** What is missing in the books at the end of [month], by asset; assets with nothing missing are left out. */
    fun due(
        home: BookHome,
        month: YearMonth,
    ): Map<Stored<FixedAsset>, BigDecimal> {
        val list = of(home)
        val booked = booked(home.firmId, list)
        return list
            .associateWith { Depreciation.accounting(it.data, month) - booked.getValue(it.id) }
            .filterValues { it.signum() > 0 }
    }

    fun note(
        home: BookHome,
        entryId: UUID,
        month: YearMonth,
        amounts: Map<UUID, BigDecimal>,
    ) = assets.book(home, entryId, month, amounts)

    /** Both plans of [asset]; the tax one for at most [HORIZON] years, compared with the highest rates [rules] knows. */
    fun plans(
        asset: Stored<FixedAsset>,
        rules: AssetTaxRules,
    ): AssetPlans {
        val booked = booked(asset.firmId, listOf(asset)).getValue(asset.id)
        val tax = asset.data.tax
        val taxYears = tax?.let { Depreciation.taxYears(asset.data, it.from.year + HORIZON, rules) }.orEmpty()
        return AssetPlans(
            accounting = Depreciation.accountingYears(asset.data),
            tax = taxYears,
            monthly = Depreciation.monthly(asset.data),
            booked = booked,
            carrying = asset.data.cost - booked,
            notChecked = notChecked(listOf(asset.data), rules, taxYears.map { it.year }),
        )
    }

    /** The depreciation of [year] on both sides, for the corporate return. */
    fun ofYear(
        home: BookHome,
        year: Int,
        rules: AssetTaxRules,
    ): YearDepreciation {
        val list = of(home)
        val inBooks = assets.booked(home.firmId, list.map { it.id }, YearMonth.of(year, 1), YearMonth.of(year, LAST_MONTH))
        val tax = list.sumOf { asset -> Depreciation.taxYears(asset.data, year, rules).firstOrNull { it.year == year }?.amount ?: NOTHING }
        return YearDepreciation(inBooks.values.fold(NOTHING, BigDecimal::add), tax, notChecked(list.map { it.data }, rules, listOf(year)))
    }

    /**
     * What nobody compared: a rate whose category has no cap in any of [years] (`tax_rate_cap`), and one that only a condition
     * allows (`tax_rate_condition`).
     */
    private fun notChecked(
        list: List<FixedAsset>,
        rules: AssetTaxRules,
        years: List<Int>,
    ): List<String> {
        val rated =
            list.mapNotNull { asset ->
                val tax = asset.tax ?: return@mapNotNull null
                Rated(asset, tax, years.mapNotNull { rules.capOf(it, tax.category) })
            }
        val open = years.isNotEmpty() && rated.any { it.caps.isEmpty() }
        val conditional = rated.any { it.needsCondition() }
        return listOfNotNull("tax_rate_cap".takeIf { open }, "tax_rate_condition".takeIf { conditional })
    }

    /** The tax plan of an asset beside the caps the packs have for it. */
    private data class Rated(
        val asset: FixedAsset,
        val tax: TaxPlan,
        val caps: List<AssetTaxCap>,
    ) {
        fun needsCondition() = caps.any { tax.yearlyRate > it.yearlyRate && tax.yearlyRate <= it.highest(asset.acquiredOn) }
    }

    private companion object {
        const val HORIZON = 100
        const val LAST_MONTH = 12
        val NOTHING = BigDecimal("0.00")
    }
}

/** The plans of one asset, for a caller who may read it. The highest rates are asked between the two transactions. */
class AssetService(
    private val records: BookRecordService<FixedAsset>,
    private val book: AssetBook,
    private val support: RecordSupport,
) {
    fun plans(
        caller: Caller,
        id: UUID,
    ): AssetPlans {
        val asset = support.transactions.inFirm(caller.firmId) { records.read(caller, id) }
        val thisYear = AbsenceCover.dayOf(support.now()).year
        val rules = book.rates(asset.data.tax?.let { it.from.year..thisYear } ?: IntRange.EMPTY)
        return support.transactions.inFirm(caller.firmId) { book.plans(asset, rules) }
    }
}

/** One draft for a month with the depreciation of every asset the books lack, months that were missed included. */
class DepreciationProposer(
    private val assets: AssetBook,
    private val rules: PostingRuleService,
    private val drafts: DraftWriter,
) : Proposer {
    override val source = EntrySources.DEPRECIATION

    override fun propose(task: ProposalTask): List<Proposed> {
        val month = BookRules.month(task.request.month, "month")
        val rule = rules.choose(task.home, source, null, task.request.rule)
        if (!rule.enabled) return listOf(Proposed.skip(month.toString(), "rule_off"))
        val due = assets.due(task.home, month)
        if (due.isEmpty()) return emptyList()
        val lines =
            due.entries
                .groupBy({ it.key.data.expenseAccountId to it.key.data.depreciationAccountId }, { it.value })
                .flatMap { (accounts, amounts) -> lines(task, accounts, amounts.reduce(BigDecimal::add)) }
        val late = due.any { (asset, amount) -> amount > Depreciation.monthly(asset.data) }
        val use = RuleUse(rule, task.chart, emptyMap())
        val reasons = RuleWriter.reasons(use, emptyMap()) + listOfNotNull("caught_up".takeIf { late })
        val origin = EntryOrigin(month.toString(), rule = rule.rule.key, reasons = reasons)
        val facts = DraftFacts(month.atEndOfMonth(), "${rule.rule.name.bg}, $month", origin)
        val amounts = due.mapKeys { it.key.id }
        return listOf(
            Proposed(month.toString(), drafts.entry(task, facts, lines)) { assets.note(task.home, it.id, month, amounts) },
        )
    }

    private fun lines(
        task: ProposalTask,
        accounts: Pair<UUID, UUID>,
        amount: BigDecimal,
    ): List<JournalLine> {
        val rule = rules.choose(task.home, source, null, task.request.rule)
        val given = mapOf("expense" to accounts.first, "accumulated" to accounts.second)
        return RuleWriter.lines(RuleUse(rule, task.chart, given), mapOf("amount" to amount))
    }
}

/** A draft that takes a disposed asset out of the books, once its depreciation is posted up to that month. */
class DisposalProposer(
    private val records: BookRecordService<FixedAsset>,
    private val assets: AssetBook,
    private val rules: PostingRuleService,
    private val drafts: DraftWriter,
) : Proposer {
    override val source = EntrySources.ASSET_DISPOSAL

    override fun propose(task: ProposalTask): List<Proposed> {
        if (task.request.refs.isEmpty()) throw ValidationFailedException("refs", "required")
        val made = drafts.made(task, task.request.refs.map { it.toString() })
        return task.request.refs.distinct().map { id ->
            val asset = records.read(task.caller, id)
            if (asset.entityId != task.home.entityId) throw ValidationFailedException("refs", "not_found")
            draft(task, asset, id.toString() in made)
        }
    }

    private fun draft(
        task: ProposalTask,
        asset: Stored<FixedAsset>,
        made: Boolean,
    ): Proposed {
        val ref = asset.id.toString()
        val disposal = asset.data.disposal
        val rule = rules.choose(task.home, source, null, task.request.rule)
        val booked = assets.booked(task.home.firmId, listOf(asset)).getValue(asset.id)
        val problem =
            when {
                asset.status != AssetStatus.DISPOSED || disposal == null -> "wrong_state"
                made -> "already_posted"
                !rule.enabled -> "rule_off"
                Depreciation.accounting(asset.data, YearMonth.from(disposal.on)) > booked -> "depreciation_due"
                else -> null
            }
        if (problem != null || disposal == null) return Proposed.skip(ref, problem ?: "wrong_state")
        val given =
            mapOf("asset" to asset.data.assetAccountId, "accumulated" to asset.data.depreciationAccountId) + task.request.accounts
        val use = RuleUse(rule, task.chart, given)
        val amounts = mapOf("cost" to asset.data.cost, "accumulated" to booked, "carrying" to asset.data.cost - booked)
        val origin = EntryOrigin(ref, asset.version, rule.rule.key, RuleWriter.reasons(use, task.request.accounts))
        val facts = DraftFacts(disposal.on, "${rule.rule.name.bg} ${asset.data.inventoryNumber}", origin, asset.data.document)
        return Proposed(ref, drafts.entry(task, facts, RuleWriter.lines(use, amounts)))
    }
}
