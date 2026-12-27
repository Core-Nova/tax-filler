package bg.taxfiller.accounting.service.books

import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.books.AssetStatus
import bg.taxfiller.accounting.model.books.BookHome
import bg.taxfiller.accounting.model.books.Disposal
import bg.taxfiller.accounting.model.books.EntrySources
import bg.taxfiller.accounting.model.books.FixedAsset
import bg.taxfiller.accounting.repository.books.AssetStore
import bg.taxfiller.accounting.repository.books.JournalStore
import bg.taxfiller.accounting.service.FieldErrors
import bg.taxfiller.accounting.service.MoveCommand
import java.math.BigDecimal

/** Fixed assets: once depreciation is in the books, what it was computed from no longer changes; the tax plan still may. */
class AssetKind(
    private val assets: AssetStore,
    private val journal: JournalStore,
    private val chart: ChartOfAccounts,
) : BookKind<FixedAsset> {
    override val type = RecordTypes.FIXED_ASSET
    override val machine = AssetStatus.MACHINE

    override fun checked(data: FixedAsset): FixedAsset {
        val asset = data.copy(inventoryNumber = data.inventoryNumber.trim(), name = data.name.trim())
        val errors = FieldErrors()
        errors.require(asset.inventoryNumber.isNotEmpty(), "inventoryNumber", "required")
        errors.require(asset.inventoryNumber.length <= NUMBER_MAX, "inventoryNumber", "too_long")
        errors.require(asset.name.isNotEmpty(), "name", "required")
        errors.require(asset.name.length <= NAME_MAX, "name", "too_long")
        errors.require(asset.cost.signum() > 0 && BookRules.fits(asset.cost), "cost", "invalid")
        errors.require(asset.inUseFrom?.isBefore(asset.acquiredOn) != true, "inUseFrom", "before_acquired")
        errors.require(part(asset.depreciatedBefore, asset.cost), "depreciatedBefore", "invalid")
        plans(errors, asset)
        errors.throwIfAny()
        return asset.copy(cost = BookRules.money(asset.cost), depreciatedBefore = BookRules.money(asset.depreciatedBefore))
    }

    private fun plans(
        errors: FieldErrors,
        asset: FixedAsset,
    ) {
        asset.accounting?.let { plan ->
            errors.require(plan.months in 1..MONTHS_MAX, "accounting.months", "invalid")
            errors.require(part(plan.residual, asset.cost), "accounting.residual", "invalid")
        }
        asset.tax?.let { plan ->
            errors.require(CATEGORY.matches(plan.category), "tax.category", "invalid")
            errors.require(plan.value.signum() >= 0 && BookRules.fits(plan.value), "tax.value", "invalid")
            errors.require(plan.yearlyRate.signum() > 0 && plan.yearlyRate <= HUNDRED, "tax.yearlyRate", "invalid")
            errors.require(part(plan.before, plan.value), "tax.before", "invalid")
        }
    }

    private fun part(
        value: BigDecimal,
        whole: BigDecimal,
    ) = value.signum() >= 0 && value <= whole && BookRules.fits(value)

    override fun requireFits(
        home: BookHome,
        before: Stored<FixedAsset>?,
        data: FixedAsset,
    ) {
        if (data.disposal != before?.data?.disposal) throw ValidationFailedException("disposal", "by_transition")
        val accounts = chart.of(home)
        val errors = FieldErrors()
        errors.require(accounts.active(data.assetAccountId) != null, "assetAccountId", "not_found")
        errors.require(accounts.active(data.depreciationAccountId) != null, "depreciationAccountId", "not_found")
        errors.require(accounts.active(data.expenseAccountId) != null, "expenseAccountId", "not_found")
        errors.throwIfAny()
        if (before != null && basis(before.data) != basis(data) && booked(before)) throw ValidationFailedException("accounting", "in_use")
    }

    /** What the booked depreciation was computed from. */
    private fun basis(asset: FixedAsset) =
        listOf(
            asset.cost,
            asset.accounting,
            asset.depreciatedBefore,
            asset.assetAccountId,
            asset.depreciationAccountId,
            asset.expenseAccountId,
        )

    private fun booked(record: Stored<FixedAsset>) = (assets.booked(record.firmId, listOf(record.id))[record.id]?.signum() ?: 0) != 0

    override fun moved(
        record: Stored<FixedAsset>,
        command: MoveCommand,
    ): FixedAsset {
        if (command.to == AssetStatus.ACTIVE) {
            if (writtenOff(record)) throw ValidationFailedException("to", "in_use")
            return record.data.copy(disposal = null)
        }
        val day = BookRules.day(command.input[AssetStatus.DISPOSED_ON], "input.${AssetStatus.DISPOSED_ON}")
        if (day.isBefore(record.data.acquiredOn)) throw ValidationFailedException("input.${AssetStatus.DISPOSED_ON}", "before_acquired")
        val reason = command.input[AssetStatus.REASON]?.trim().orEmpty()
        if (reason.isEmpty()) throw ValidationFailedException("input.${AssetStatus.REASON}", "required")
        if (reason.length > NAME_MAX) throw ValidationFailedException("input.${AssetStatus.REASON}", "too_long")
        return record.data.copy(disposal = Disposal(day, reason))
    }

    private fun writtenOff(record: Stored<FixedAsset>): Boolean {
        val ref = record.id.toString()
        return ref in journal.made(record.firmId, record.entityId, EntrySources.ASSET_DISPOSAL, listOf(ref))
    }

    override fun keptBy(record: Stored<FixedAsset>): String? = "in_use".takeIf { booked(record) || writtenOff(record) }

    private companion object {
        const val NUMBER_MAX = 40
        const val NAME_MAX = 200

        /** A hundred years. */
        const val MONTHS_MAX = 1200
        val CATEGORY = Regex("^[A-Za-z0-9_]{1,20}$")
        val HUNDRED = BigDecimal("100")
    }
}
