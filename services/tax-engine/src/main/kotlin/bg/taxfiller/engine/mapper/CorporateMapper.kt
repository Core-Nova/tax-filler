package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.dto.CorporateAdjustmentOption
import bg.taxfiller.engine.dto.CorporateAssetCategoryView
import bg.taxfiller.engine.dto.CorporateAssetOptionView
import bg.taxfiller.engine.dto.CorporateBasis
import bg.taxfiller.engine.dto.CorporateInstalmentView
import bg.taxfiller.engine.dto.CorporateLayoutResponse
import bg.taxfiller.engine.dto.CorporateOption
import bg.taxfiller.engine.dto.CorporateResponse
import bg.taxfiller.engine.dto.CorporateReturnResponse
import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporateReturnComputed
import bg.taxfiller.engine.rules.corporate.CorporatePack

/** The pack of company tax rules a call used, with its version. */
data class CorporateSource(
    val version: String,
    val checksum: String,
    val pack: CorporatePack,
)

/** Company tax results and pack lists as the answers of the API (TX13). */
object CorporateMapper {
    fun yearly(
        entityKind: String,
        source: CorporateSource,
        computed: CorporateReturnComputed,
    ): CorporateReturnResponse =
        CorporateReturnResponse(
            basis = basis(source, computed.topics),
            entityKind = entityKind,
            returnForm = requireNotNull(source.pack.entity(entityKind)).returnForm,
            fileAvailable = false,
            fileNote = source.pack.main.fileNote,
            result = computed,
        )

    fun <T> result(
        source: CorporateSource,
        topics: Set<String>,
        computed: T,
    ): CorporateResponse<T> = CorporateResponse(basis(source, topics), computed)

    fun layout(source: CorporateSource): CorporateLayoutResponse {
        val pack = source.pack
        return CorporateLayoutResponse(
            basis = basis(source, null),
            fileAvailable = false,
            fileNote = pack.main.fileNote,
            entityKinds =
                pack.main.entityKinds.map { CorporateOption(it.kind, it.name, Amounts.percentText(it.taxPercent), legalRef = it.legalRef) },
            adjustments = adjustments(pack),
            assetCategories = assets(pack),
            donationKinds =
                pack.main.donations.kinds.map {
                    CorporateOption(it.kind, it.name, it.capPercent?.let(Amounts::percentText), legalRef = it.legalRef)
                },
            socialKinds =
                pack.parts.expenseTax.socialKinds
                    .map { CorporateOption(it.kind, it.name, null, it.explanation, it.legalRef) },
            useKinds =
                pack.parts.expenseTax.useKinds.map {
                    CorporateOption(it.kind, it.name, it.flatPercent?.let(Amounts::percentText), it.explanation, it.legalRef)
                },
            paymentKinds =
                pack.parts.withholding.payments.map {
                    CorporateOption(it.kind, it.name, Amounts.percentText(it.percent), it.explanation, it.legalRef)
                },
            sizes =
                pack.parts.sizes.sizes
                    .map { CorporateOption(it.category, it.name, null, it.prepares, pack.parts.sizes.legalRef) },
            instalments =
                pack.parts.advances.instalments.map {
                    CorporateInstalmentView(it.kind, it.name, Amounts.round(it.netSalesAbove).toPlainString(), it.legalRef)
                },
        )
    }

    private fun adjustments(pack: CorporatePack): List<CorporateAdjustmentOption> =
        pack.parts.adjustments.adjustments.map {
            CorporateAdjustmentOption(
                code = it.code,
                name = it.name,
                kind = it.kind,
                enter = it.enter,
                rowIncrease = it.rowIncrease,
                rowDecrease = it.rowDecrease,
                explanation = it.explanation,
                legalRef = it.legalRef,
                verify = it.verify,
            )
        }

    private fun assets(pack: CorporatePack): List<CorporateAssetCategoryView> =
        pack.parts.assets.categories.map { c ->
            CorporateAssetCategoryView(
                code = c.category,
                name = c.name,
                percent = c.percent?.let(Amounts::percentText),
                minYears = c.minYears,
                options =
                    c.options.map { CorporateAssetOptionView(it.option, it.name, Amounts.percentText(it.percent), it.acquiredFrom) },
            )
        }

    /** [topics] null: every note of the pack. */
    private fun basis(
        source: CorporateSource,
        topics: Set<String>?,
    ): CorporateBasis {
        val pack = source.pack
        return CorporateBasis(
            taxYear = pack.main.taxYear,
            currency = pack.main.currency,
            packVersion = source.version,
            packChecksum = source.checksum,
            verify = if (topics == null) pack.book.allVerify else pack.book.verify(topics),
            notChecked = if (topics == null) pack.book.allNotChecked else pack.book.notChecked(topics),
        )
    }
}
