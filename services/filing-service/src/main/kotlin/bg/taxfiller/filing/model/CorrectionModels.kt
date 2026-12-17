package bg.taxfiller.filing.model

import bg.taxfiller.filing.TaxCase
import java.time.LocalDate
import java.util.UUID

/**
 * How long a filed return of a tax year may be corrected, as the year's rule pack says (tax-engine `corrections` of
 * `GET /v1/{country}/{year}/deadlines`, PV20 `[verify deadline]`). The dates are never in this service's code.
 */
data class CorrectionWindow(
    val filingDeadline: LocalDate,
    val correctionLimit: LocalDate,
    val legalRef: String,
    val verify: Boolean,
)

/** Reads the correction window of a jurisdiction (the case's country and year, CY09); null when the pack has none or tax-engine cannot answer. */
fun interface CorrectionWindowSource {
    fun windowOf(
        jurisdiction: EngineJurisdiction,
        bearerToken: String,
    ): CorrectionWindow?
}

/**
 * Where today falls in the correction window (PV20): until the filing deadline a new full return replaces the filed one;
 * until the correction limit one correction is allowed; after it only the NRA's procedure (ДОПК чл. 103-104). Unknown
 * when the window could not be read. Starting a correction is never refused for the phase: the client shows a notice
 * ("check the deadline with the NRA") for every phase but [REPLACES_ORIGINAL].
 */
enum class CorrectionPhase(
    val wire: String,
) {
    REPLACES_ORIGINAL("replaces_original"),
    ONE_CORRECTION("one_correction"),
    NRA_PROCEDURE("nra_procedure"),
    UNKNOWN("unknown"),
    ;

    companion object {
        /** The phase of [today] in [window]; both limits are the last day of their phase. */
        fun on(
            window: CorrectionWindow?,
            today: LocalDate,
        ): CorrectionPhase =
            when {
                window == null -> UNKNOWN
                !today.isAfter(window.filingDeadline) -> REPLACES_ORIGINAL
                !today.isAfter(window.correctionLimit) -> ONE_CORRECTION
                else -> NRA_PROCEDURE
            }
    }
}

/** Why a case cannot be corrected now; null in [CorrectionState.blockedBy] when it can. */
enum class CorrectionBlock(
    val code: String,
) {
    /** Only a filed return is corrected. */
    NOT_FILED("case_not_filed"),

    /** A correction of this return is open: continue it instead. */
    OPEN("correction_already_open"),

    /** A later return of the same year (a filed correction) is the one to correct. */
    NOT_LATEST("not_latest_return"),
}

/**
 * The correction side of one case (PV20): what it corrects (for a corrective case), the open correction of it, whether a
 * correction can be started now and where today falls in the year's correction window.
 */
data class CorrectionState(
    val case: TaxCase,
    val openCorrectionId: UUID?,
    val blockedBy: CorrectionBlock?,
    val phase: CorrectionPhase,
    val window: CorrectionWindow?,
)
