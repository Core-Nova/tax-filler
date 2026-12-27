package bg.taxfiller.accounting.mapper.payroll

import bg.taxfiller.accounting.model.payroll.ComputedDeclarations
import bg.taxfiller.accounting.model.payroll.Declaration1
import bg.taxfiller.accounting.model.payroll.RunCorrection

/** Hides personal numbers: no answer of this service holds one, only its last digits, to tell two people apart. */
internal object Masks {
    private const val SHOWN = 4
    private val PERSONAL = Regex("^[0-9]{10}$")

    fun identifier(value: String): String = "*".repeat((value.length - SHOWN).coerceAtLeast(0)) + value.takeLast(SHOWN)

    fun declarations(value: ComputedDeclarations): ComputedDeclarations = value.copy(declaration1 = value.declaration1.map(::row))

    fun correction(value: RunCorrection): RunCorrection = value.copy(declaration1 = value.declaration1.map(::row))

    /** Any field with the shape of a personal number: the person's, and that of an employer who is a person. */
    private fun row(row: Declaration1): Declaration1 =
        row.copy(fields = row.fields.mapValues { (_, value) -> if (PERSONAL.matches(value)) identifier(value) else value })
}
