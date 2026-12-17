package bg.taxfiller.engine.form

import bg.taxfiller.engine.PackKey
import bg.taxfiller.engine.Text
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.math.BigDecimal

/**
 * One row of the form as data. [code] is stable and never a number of the official form; [from] is a path into
 * the computation. A [repeat] row has one copy per element of the list path in [repeat] and reads [from] from
 * that element; a [total] row sums every value its path reaches; [sign] splits a signed result into the
 * amount to pay (`to_pay`) or to refund (`to_refund`). [round] is how the form itself cuts the amount:
 * null keeps 2 places (half-up), `whole_down` cuts down to whole units ([Money.wholeDown]; Part IV rows 11 and
 * 12). [formRow] is the number on the official form, filled only where the year's form is at hand.
 */
data class FormRowDef(
    val code: String,
    val label: Text,
    val from: String,
    val repeat: String? = null,
    val total: Boolean = false,
    val sign: String? = null,
    val formRow: String? = null,
    val round: String? = null,
)

/**
 * A row of the official form that the engine does not compute: the person's choice or personal data, filled by
 * filing-service and submission-service. It has a stable [code] and the number [formRow], and no value here.
 */
data class FormExternalRow(
    val code: String,
    val label: Text,
    val formRow: String,
)

/**
 * A part of the main form (I to V). A part with [derived] has no rows: the engine fills it from the rest.
 * [external] lists the rows of the part that others fill.
 */
data class FormPart(
    val id: String,
    val title: Text,
    val derived: String? = null,
    val rows: List<FormRowDef> = emptyList(),
    val external: List<FormExternalRow> = emptyList(),
)

/** An appendix of the form. [provisional] means the numbering or content is unconfirmed: it goes to `verify` when used. */
data class FormAppendix(
    val id: String,
    val title: Text,
    val provisional: Boolean = false,
    val rows: List<FormRowDef> = emptyList(),
)

/**
 * A document attached to the return that is not an appendix of form 2001: образец 2004 (statement of the final
 * insurable income, Part III row 14.1), the declarations of form 2005 (row 15) and 2006 (row 16). [partIIIRow] is its
 * row in Part III. It is listed in `attachments` of the computation when the amounts [attachedWhen] reaches
 * add up to more than zero. [rows] are the engine's values that belong on the attachment (none for a declaration).
 */
data class FormAttachment(
    val id: String,
    val partIIIRow: String,
    val title: Text,
    val attachedWhen: String,
    val rows: List<FormRowDef> = emptyList(),
)

/**
 * Form 2001 of one tax year as data (`rulepacks/<country>/<year>/form.yaml`). Checked when built: structure in the
 * constructor, paths against the computation by [checkPaths].
 */
data class FormModel(
    val formVersion: String,
    val taxYear: Int,
    val parts: List<FormPart>,
    val appendices: List<FormAppendix>,
    val attachments: List<FormAttachment> = emptyList(),
) {
    init {
        require(formVersion.isNotBlank()) { "form.yaml needs a formVersion" }
        require(parts.map { it.id }.toSet().size == parts.size) { "two parts with one id in form.yaml" }
        require(appendices.map { it.id }.toSet().size == appendices.size) { "two appendices with one id in form.yaml" }
        val ids = appendices.map { it.id } + attachments.map { it.id }
        require(ids.toSet().size == ids.size) { "an attachment id repeats an appendix or attachment id in form.yaml" }
        attachments.forEach {
            require(it.partIIIRow.isNotBlank() && it.title.bg.isNotBlank() && it.title.en.isNotBlank()) {
                "attachment ${it.id} needs a Part III row and both titles"
            }
        }
        val codes = allRows().map { it.code } + parts.flatMap { p -> p.external.map { it.code } }
        require(codes.toSet().size == codes.size) {
            "two rows with one code in form.yaml: ${codes.groupBy { it }.filter { it.value.size > 1 }.keys}"
        }
        parts.forEach {
            require(
                it.derived == null || it.derived == DERIVED_APPENDICES,
            ) { "part ${it.id}: unknown derived '${it.derived}'" }
        }
        parts.filter { it.derived != null }.forEach { require(it.rows.isEmpty()) { "part ${it.id} is derived and cannot have rows" } }
        allRows().forEach { checkRow(it) }
    }

    fun allRows(): List<FormRowDef> = parts.flatMap { it.rows } + appendices.flatMap { it.rows } + attachments.flatMap { it.rows }

    private fun checkRow(row: FormRowDef) {
        require(
            row.code.isNotBlank() && row.label.bg.isNotBlank() && row.label.en.isNotBlank(),
        ) { "row ${row.code} needs a code and both labels" }
        require(row.sign == null || row.sign in SIGNS) { "row ${row.code}: unknown sign '${row.sign}'" }
        require(row.round == null || row.round in ROUNDS) { "row ${row.code}: unknown round '${row.round}'" }
        require(row.round == null || row.repeat == null) { "row ${row.code}: round is for single rows of the main form" }
        require(row.repeat == null || !row.total) { "row ${row.code} cannot be both repeat and total" }
        require((row.repeat != null) == row.code.contains(REPEAT_MARK)) {
            "row ${row.code}: the code has $REPEAT_MARK exactly when the row repeats"
        }
        val path = FormPath.parse(row.from)
        if (row.repeat != null) {
            require(FormPath.parse(row.repeat).endsInList) { "row ${row.code}: repeat must name a list" }
            require(!path.isMulti) { "row ${row.code}: a repeated row reads one value of each element" }
        } else {
            require(!path.hasEach || row.total) { "row ${row.code}: a path through [] needs total: true" }
            require(!row.total || path.isMulti) { "row ${row.code}: total: true on a path that reaches one value" }
        }
    }

    /** Reads every path on [prototype]: unknown fields, a filter value outside a closed set, or a non-money value fail here. */
    fun checkPaths(prototype: Map<String, Any?>) {
        allRows().forEach { checkRowPaths(it, prototype) }
        attachments.forEach { checkAttachedWhen(it, prototype) }
    }

    private fun checkAttachedWhen(
        attachment: FormAttachment,
        prototype: Map<String, Any?>,
    ) {
        val path = FormPath.parse(attachment.attachedWhen)
        checkClosedFilters(FormRowDef("attachment ${attachment.id}", attachment.title, attachment.attachedWhen), path)
        path.resolve(prototype, anyFilterValue = true).forEach {
            require(it.value is BigDecimal) { "attachment ${attachment.id}: '${attachment.attachedWhen}' does not reach an amount" }
        }
    }

    private fun checkRowPaths(
        row: FormRowDef,
        prototype: Map<String, Any?>,
    ) {
        val from = FormPath.parse(row.from)
        checkClosedFilters(row, from)
        if (row.repeat == null) {
            checkMoney(row, from.resolve(prototype, anyFilterValue = true))
            return
        }
        val list = FormPath.parse(row.repeat)
        checkClosedFilters(row, list)
        list.resolve(prototype, anyFilterValue = true).forEach { checkMoney(row, from.resolve(it.value)) }
    }

    private fun checkClosedFilters(
        row: FormRowDef,
        path: FormPath,
    ) {
        path.filters.forEach { f ->
            val known = ComputationTree.closedFilterValues[f.field] ?: return@forEach
            require(f.value in known) { "row ${row.code}: '${f.value}' is not a value of ${f.field} (${known.sorted()})" }
        }
    }

    private fun checkMoney(
        row: FormRowDef,
        reached: List<Reached>,
    ) {
        reached.forEach { require(it.value is BigDecimal) { "row ${row.code}: '${row.from}' does not reach an amount" } }
    }

    companion object {
        const val REPEAT_MARK = "[]"
        const val DERIVED_APPENDICES = "appendices"
        val SIGNS = setOf("to_pay", "to_refund")
        const val ROUND_WHOLE_DOWN = "whole_down"
        val ROUNDS = setOf(ROUND_WHOLE_DOWN)
        private val mapper = ObjectMapper().registerKotlinModule()

        /** Reads `rulepacks/<country>/<year>/form.yaml`, checks structure and paths, and fails with the reason when anything is wrong. */
        fun load(key: PackKey): FormModel {
            val stream =
                FormModel::class.java.getResourceAsStream(key.file("form.yaml"))
                    ?: throw IllegalArgumentException("no form model for $key")
            return parse(stream.use { it.reader(Charsets.UTF_8).readText() }).also {
                require(it.taxYear == key.year) { "form.yaml of $key says tax year ${it.taxYear}" }
            }
        }

        /** Builds a checked model from YAML text (also used by tests with a deliberately bad file). */
        fun parse(yaml: String): FormModel {
            val tree: Any =
                org.yaml.snakeyaml
                    .Yaml()
                    .load(yaml)
            return mapper.convertValue(tree, FormModel::class.java).also { it.checkPaths(ComputationTree.prototype()) }
        }
    }
}
