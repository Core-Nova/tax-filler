package bg.taxfiller.jurisdiction

import java.math.BigDecimal
import java.time.LocalDate

/**
 * The computation of one country's return for the tax years its adapter supports. A pure function of the pack and the
 * input: no clock, no state, no I/O besides [JurisdictionPack.read]. Answers in the input are already the effective
 * ones (the interview runner applied the conditions). Unknown or contradictory input yields issues, never an exception.
 */
interface TaxCalculator {
    /** Computes the return of [input] with [pack]. */
    fun calculate(
        pack: JurisdictionPack,
        input: CalculationInput,
    ): CalculationResult

    /** The synthetic case of an anonymous quick estimate: the pack's own questions answered from the few numbers given. */
    fun estimate(
        pack: JurisdictionPack,
        request: EstimateRequest,
    ): CalculationInput

    /** What [input] still lacks besides unanswered questions: required documents and details. */
    fun missing(
        pack: JurisdictionPack,
        input: CalculationInput,
    ): List<MissingItem>

    /** The pack parameter [key] on [on] (null: the value of the whole year); null when the pack has none. */
    fun parameter(
        pack: JurisdictionPack,
        key: String,
        on: LocalDate?,
    ): PackParameter?
}

/**
 * One number of a pack's parameters as a service reads it (CY04: the estimate band): its [value] (null while a
 * provisional amount is still unknown) and whether it is [provisional], so the caller can list [key] in `verify`.
 */
data class PackParameter(
    val key: String,
    val value: BigDecimal?,
    val provisional: Boolean,
)
