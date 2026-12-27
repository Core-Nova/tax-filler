package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.Amounts
import bg.taxfiller.engine.model.CorporateDirection
import bg.taxfiller.engine.model.CorporateLine
import bg.taxfiller.engine.model.CorporateSection
import bg.taxfiller.engine.model.RuleFinding
import java.math.BigDecimal

/** What one step of the return adds: lines of the working paper, findings, and topics of the notes that matter. */
data class CorporatePart(
    val lines: List<CorporateLine> = emptyList(),
    val findings: List<RuleFinding> = emptyList(),
    val topics: Set<String> = emptySet(),
) {
    operator fun plus(other: CorporatePart) = CorporatePart(lines + other.lines, findings + other.findings, topics + other.topics)

    fun total(section: CorporateSection): BigDecimal =
        lines.filter { it.section == section }.fold(Amounts.NONE) { sum, line -> sum + line.amount }
}

/** The figure an adjustment starts from and what a person sees beside it. */
data class CorporateFigure(
    val amount: BigDecimal,
    val source: BigDecimal? = null,
    val percent: String? = null,
    val ref: String? = null,
    val entered: Boolean = false,
)

/** Writes lines of the working paper with the texts and form rows of the pack. */
class CorporatePaper(
    private val pack: CorporatePack,
) {
    /** A fixed line; [CorporateFigure.entered] for a figure that came with the request. */
    fun line(
        key: String,
        figure: CorporateFigure,
    ): CorporateLine {
        val def = pack.line(key)
        return CorporateLine(
            section = def.section,
            key = def.key,
            ref = figure.ref,
            formCode = def.formCode,
            formRow = def.formRow,
            name = def.name,
            source = figure.source,
            percent = figure.percent,
            amount = figure.amount,
            entered = figure.entered,
            difference = null,
            explanation = def.explanation,
            legalRef = def.legalRef,
            verify = def.verify,
        )
    }

    fun adjustment(
        def: CorporateAdjustmentDef,
        direction: CorporateDirection,
        figure: CorporateFigure,
    ): CorporateLine {
        val increase = direction == CorporateDirection.INCREASE
        return CorporateLine(
            section = if (increase) CorporateSection.INCREASES else CorporateSection.DECREASES,
            key = def.code,
            ref = figure.ref,
            formCode = null,
            formRow = if (increase) def.rowIncrease else def.rowDecrease,
            name = def.name,
            source = figure.source,
            percent = figure.percent,
            amount = figure.amount,
            entered = figure.entered,
            difference = def.kind,
            explanation = def.explanation,
            legalRef = def.legalRef,
            verify = def.verify,
        )
    }
}
