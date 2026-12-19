package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.ParameterReader
import bg.taxfiller.jurisdictions.bg.model.Issue
import bg.taxfiller.jurisdictions.bg.model.Missing
import bg.taxfiller.jurisdictions.bg.model.MissingKind
import bg.taxfiller.jurisdictions.bg.model.Severity
import bg.taxfiller.jurisdictions.bg.model.Step
import java.math.BigDecimal

/**
 * The state of one computation: the input, the parameters read so far, and what the steps found
 * (issues, missing details, explanation steps). Made per request, never shared.
 */
class Run2026(
    val taxYear: Int,
    val input: CalculationInput,
    val params: ParameterReader,
    val messages: Messages2026,
) {
    val issues = mutableListOf<Issue>()
    val missing = mutableListOf<Missing>()
    val steps = mutableListOf<Step>()

    /** Provenance of the steps that depend on all incomes: the income ids, or the income answer when there are none. */
    var incomeRefs: List<String> = listOf("answer:S1")

    fun answer(key: String): Any? = input.answers[key]

    fun eq(
        key: String,
        value: String,
    ): Boolean = answer(key)?.toString() == value

    fun includes(
        key: String,
        value: String,
    ): Boolean = value in values(key)

    /** The options of a choice answer: the list of a multi-choice answer, or a single option as a list of one. */
    fun values(key: String): List<String> =
        when (val raw = answer(key)) {
            null -> emptyList()
            is Collection<*> -> raw.mapNotNull { it?.toString() }
            else -> listOf(raw.toString())
        }

    fun itemsOf(docType: String): List<CaseDocumentItem> = input.items.filter { it.docType == docType }

    fun issue(
        severity: Severity,
        code: String,
        refs: List<String>,
    ) {
        if (issues.none { it.code == code && it.refs == refs }) {
            issues += Issue(severity, code, refs, messages.issue(code))
        }
    }

    fun error(
        code: String,
        vararg refs: String,
    ) = issue(Severity.ERROR, code, refs.toList())

    fun warning(
        code: String,
        vararg refs: String,
    ) = warning(code, refs.toList())

    fun warning(
        code: String,
        refs: List<String>,
    ) = issue(Severity.WARNING, code, refs)

    /** A warning whose text carries values (`{name}` in messages.yaml), such as an amount the person must pass on. */
    fun warning(
        code: String,
        values: Map<String, String>,
        refs: List<String>,
    ) {
        if (issues.none { it.code == code && it.refs == refs }) {
            issues += Issue(Severity.WARNING, code, refs, messages.issue(code, values))
        }
    }

    fun needDetail(
        key: String,
        refs: List<String>,
    ) {
        if (missing.none { it.key == key }) {
            missing += Missing(MissingKind.DETAIL, key, messages.detail(key), refs)
        }
    }

    /** A non-negative amount from a money answer; null when absent. The interview has already refused bad amounts. */
    fun amountAnswer(key: String): BigDecimal? = parseAmount(answer(key), "answer:$key")

    /** A non-negative amount from the case's details; null when absent (the caller says what is missing). */
    fun detail(key: String): BigDecimal? = parseAmount(input.details[key], "detail:$key")

    /** True when the detail is present but not a valid amount (it has been refused with `invalid_amount`, so it is not missing). */
    fun detailInvalid(key: String): Boolean {
        val text = amountText(input.details[key])
        return !text.isNullOrEmpty() && !AMOUNT.matches(text)
    }

    private fun amountText(raw: Any?): String? =
        when (raw) {
            null -> null
            is String -> raw.trim()
            is Int, is Long -> raw.toString()
            else -> ""
        }

    fun parseAmount(
        raw: Any?,
        ref: String,
    ): BigDecimal? {
        val text = amountText(raw)
        if (text.isNullOrEmpty()) return null
        val value = if (AMOUNT.matches(text)) text.toBigDecimal() else null
        if (value == null) error("invalid_amount", ref)
        return value
    }

    companion object {
        private val AMOUNT = Regex("^[0-9]{1,12}(\\.[0-9]{1,6})?$")
    }
}

/** Typed access to the fields of one confirmed document item. */
class ItemFields(
    private val run: Run2026,
    val item: CaseDocumentItem,
) {
    val ref: String = "item:${item.id}"

    fun amount(key: String): BigDecimal? = run.parseAmount(item.fields[key], ref)

    fun text(key: String): String? = item.fields[key]?.trim()?.takeIf { it.isNotEmpty() }

    /** The flag when the field is there, null when it is not (the caller has another source). */
    fun optionalFlag(key: String): Boolean? = text(key)?.let { it.lowercase() in TRUE_VALUES }

    fun flag(key: String): Boolean = item.fields[key]?.trim()?.lowercase() in TRUE_VALUES

    /** Warns when the item's `tax_year` is not the year of the computation. */
    fun warnOtherYear() {
        val year = text("tax_year") ?: return
        if (year != run.taxYear.toString()) run.warning("item_year_mismatch", ref)
    }

    /** True when every key has an amount; otherwise records an error and a missing detail per gap. */
    fun requireAmounts(vararg keys: String): Boolean = requireAmounts(keys.toList())

    fun requireAmounts(keys: List<String>): Boolean {
        val gaps = keys.filter { amount(it) == null }
        gaps.forEach {
            run.error("item_field_missing", ref)
            val key = "${item.docType}.$it"
            if (run.missing.none { m -> m.key == key && m.refs == listOf(ref) }) {
                run.missing += Missing(MissingKind.DETAIL, key, run.messages.field(item.docType, it), listOf(ref))
            }
        }
        return gaps.isEmpty()
    }

    /** The text of [key]; records an error and a missing detail when it is not there. */
    fun requireText(key: String): String? {
        val value = text(key)
        if (value == null) {
            run.error("item_field_missing", ref)
            val missingKey = "${item.docType}.$key"
            if (run.missing.none { m -> m.key == missingKey && m.refs == listOf(ref) }) {
                run.missing += Missing(MissingKind.DETAIL, missingKey, run.messages.field(item.docType, key), listOf(ref))
            }
        }
        return value
    }

    companion object {
        private val TRUE_VALUES = setOf("true", "yes", "1", "on")
    }
}
