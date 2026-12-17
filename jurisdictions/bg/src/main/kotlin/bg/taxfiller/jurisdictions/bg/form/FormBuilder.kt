package bg.taxfiller.jurisdictions.bg.form

import bg.taxfiller.jurisdictions.bg.Money
import bg.taxfiller.jurisdictions.bg.model.AttachmentRef
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.model.FormRow
import java.math.BigDecimal

/** What the form model made of one computation: the rows, the appendices Part III lists, and the `verify` keys of provisional ones. */
data class FormResult(
    val rows: List<FormRow>,
    val appendices: List<String>,
    val attachments: List<AttachmentRef>,
    val verify: List<String>,
)

/**
 * Fills the form model from a computation. Values are the computation's own, rounded half-up to 2 places
 * at the row, or cut down to whole units where the row says `round: whole_down` (the form's own rule). Each row carries the provenance of the source it was read from. Part III is derived: an
 * appendix is attached when at least one of its rows is not zero.
 */
class FormBuilder(
    private val model: FormModel,
) {
    fun build(computation: Computation): FormResult {
        val tree = ComputationTree.of(computation)
        val defaultRefs = computation.incomes.map { "income:${it.id}" }
        val rows = mutableListOf<FormRow>()
        model.parts.forEach { part -> part.rows.forEach { rows += emit(it, tree, defaultRefs) } }
        val attached = mutableListOf<FormAppendix>()
        for (appendix in model.appendices) {
            val own = appendix.rows.flatMap { emit(it, tree, defaultRefs) }
            rows += own
            if (own.any { it.value.signum() != 0 }) attached += appendix
        }
        val attachments = model.attachments.filter { attachedOrNot(it, tree, defaultRefs, rows) }
        return FormResult(
            rows,
            attached.map { it.id },
            attachments.map { AttachmentRef(it.id, it.partIIIRow, it.title) },
            attached.filter { it.provisional }.map { "form.appendix.${it.id}" },
        )
    }

    /** Emits the rows of an attachment and tells whether it is attached: what its path reaches adds up to more than zero. */
    private fun attachedOrNot(
        attachment: FormAttachment,
        tree: Map<String, Any?>,
        defaultRefs: List<String>,
        rows: MutableList<FormRow>,
    ): Boolean {
        rows += attachment.rows.flatMap { emit(it, tree, defaultRefs) }
        val reached = FormPath.parse(attachment.attachedWhen).resolve(tree, defaultRefs)
        return reached.fold(BigDecimal.ZERO) { acc, r -> acc + (r.value as BigDecimal) }.signum() > 0
    }

    private fun emit(
        def: FormRowDef,
        tree: Map<String, Any?>,
        defaultRefs: List<String>,
    ): List<FormRow> {
        val from = FormPath.parse(def.from)
        if (def.repeat == null) return listOf(single(def, from, tree, defaultRefs))
        val elements = FormPath.parse(def.repeat).resolve(tree, defaultRefs)
        return elements.mapIndexed { index, element ->
            val value = from.resolve(element.value, element.refs).single()
            FormRow(def.code.replace(FormModel.REPEAT_MARK, "[${index + 1}]"), def.label, money(def, value.value), element.refs)
        }
    }

    private fun single(
        def: FormRowDef,
        from: FormPath,
        tree: Map<String, Any?>,
        defaultRefs: List<String>,
    ): FormRow {
        val reached = from.resolve(tree, defaultRefs)
        check(
            def.total || reached.size <= 1,
        ) { "row ${def.code} reached ${reached.size} values; a row that adds several must say total: true" }
        val sum = reached.fold(BigDecimal.ZERO) { acc, r -> acc + (r.value as BigDecimal) }
        return FormRow(def.code, def.label, money(def, sum), reached.flatMap { it.refs }.distinct())
    }

    private fun money(
        def: FormRowDef,
        value: Any?,
    ): BigDecimal {
        val amount = value as BigDecimal
        val signed =
            when (def.sign) {
                "to_pay" -> amount.max(BigDecimal.ZERO)
                "to_refund" -> amount.negate().max(BigDecimal.ZERO)
                else -> amount
            }
        return if (def.round == FormModel.ROUND_WHOLE_DOWN) Money.wholeDown(signed) else Money.round(signed)
    }
}
