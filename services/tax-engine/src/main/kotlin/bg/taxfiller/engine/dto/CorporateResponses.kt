package bg.taxfiller.engine.dto

import bg.taxfiller.engine.model.CorporateDifferenceKind
import bg.taxfiller.engine.model.CorporateDirection
import bg.taxfiller.engine.model.CorporateInstalments
import bg.taxfiller.engine.model.CorporateReturnComputed
import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.jurisdiction.LocalText
import java.time.LocalDate

/** The rule pack an answer about company tax was made with, and what a person still has to check. */
data class CorporateBasis(
    val taxYear: Int,
    val currency: String,
    val packVersion: String,
    val packChecksum: String,
    val verify: List<PackNote>,
    val notChecked: List<PackNote>,
)

/** The yearly return (`POST .../corporate/return/compute`). [fileAvailable] is always false and [fileNote] says why. */
data class CorporateReturnResponse(
    val basis: CorporateBasis,
    val entityKind: String,
    val returnForm: String,
    val fileAvailable: Boolean,
    val fileNote: LocalText,
    val result: CorporateReturnComputed,
)

/** Instalments, withholding tax or size category, with their basis. */
data class CorporateResponse<T>(
    val basis: CorporateBasis,
    val result: T,
)

/** Something a person picks in a form; [percent] is its rate, limit or flat share. */
data class CorporateOption(
    val code: String,
    val name: LocalText,
    val percent: String? = null,
    val explanation: LocalText? = null,
    val legalRef: String? = null,
)

/** An adjustment; [enter] is empty when the engine computes it. */
data class CorporateAdjustmentOption(
    val code: String,
    val name: LocalText,
    val kind: CorporateDifferenceKind,
    val enter: List<CorporateDirection>,
    val rowIncrease: String?,
    val rowDecrease: String?,
    val explanation: LocalText,
    val legalRef: String,
    val verify: Boolean,
)

/** A higher rate of an asset category; [acquiredFrom] when only later assets have it. */
data class CorporateAssetOptionView(
    val code: String,
    val name: LocalText,
    val percent: String,
    val acquiredFrom: LocalDate?,
)

/** An asset category: [percent], or [minYears] when the rate follows the years of use. */
data class CorporateAssetCategoryView(
    val code: String,
    val name: LocalText,
    val percent: String?,
    val minYears: Int?,
    val options: List<CorporateAssetOptionView>,
)

/** When a kind of instalments is owed: net sales of two years ago above [netSalesAbove]. */
data class CorporateInstalmentView(
    val kind: CorporateInstalments,
    val name: LocalText,
    val netSalesAbove: String,
    val legalRef: String,
)

/** The lists the forms of company tax are drawn from (`GET .../corporate/layout`). */
data class CorporateLayoutResponse(
    val basis: CorporateBasis,
    val fileAvailable: Boolean,
    val fileNote: LocalText,
    val entityKinds: List<CorporateOption>,
    val adjustments: List<CorporateAdjustmentOption>,
    val assetCategories: List<CorporateAssetCategoryView>,
    val donationKinds: List<CorporateOption>,
    val socialKinds: List<CorporateOption>,
    val useKinds: List<CorporateOption>,
    val paymentKinds: List<CorporateOption>,
    val sizes: List<CorporateOption>,
    val instalments: List<CorporateInstalmentView>,
)
