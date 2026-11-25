package bg.taxfiller.filing.service

import bg.taxfiller.filing.FieldValues
import bg.taxfiller.filing.InvalidFieldValue
import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.DetailsInput
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.web.Problem
import org.springframework.stereotype.Component
import java.math.BigDecimal

/** The details are not valid; [errors] name each field by path and give a stable code. Never carries a value. */
class FieldValidationException(
    val errors: List<Problem.FieldError>,
) : RuntimeException("validation_failed")

/** Collects every problem of a request, so the person sees them all at once. */
internal class FieldErrors {
    private val found = mutableListOf<Problem.FieldError>()

    fun add(
        field: String,
        code: String,
    ) {
        found += Problem.FieldError(field, code)
    }

    /** Runs [block]; an [InvalidFieldValue] becomes an error on [field] and the result is null. */
    fun <T> check(
        field: String,
        block: () -> T?,
    ): T? =
        try {
            block()
        } catch (e: InvalidFieldValue) {
            add(field, e.code)
            null
        }

    fun throwIfAny() {
        if (found.isNotEmpty()) throw FieldValidationException(found.toList())
    }
}

/**
 * Checks "Your details": names, identifiers by checksum, contact data, the computation inputs by their kind, and the
 * children of forms 2005 and 2006 ([ChildrenValidator]), and the spouse and the repaired home of Appendix 10
 * ([ReliefPartyValidator]). When children are given, the counts `children.count` and
 * `children.disabled_count` follow from them: a different count sent with them is refused (`children_count_mismatch`).
 */
@Component
class DetailsValidator(
    private val childrenValidator: ChildrenValidator,
    private val reliefParties: ReliefPartyValidator,
) {
    fun validate(input: DetailsInput): TaxpayerDetails {
        val errors = FieldErrors()
        val children = childrenValidator.validate(input.children, errors)
        val result =
            TaxpayerDetails(
                firstName = errors.check("firstName") { name(input.firstName) },
                middleName = errors.check("middleName") { name(input.middleName) },
                lastName = errors.check("lastName") { name(input.lastName) },
                egn = errors.check("egn") { text(input.egn)?.let { FieldValues.normalize("egn", it) as String } },
                iban = errors.check("iban") { text(input.iban)?.let { bulgarianIban(it) } },
                address = errors.check("address") { text(input.address)?.also { limit(it, MAX_ADDRESS, "invalid_address") } },
                phone = errors.check("phone") { text(input.phone)?.also { match(PHONE, it, "invalid_phone") } },
                email = errors.check("email") { text(input.email)?.also { email(it) } },
                details = withChildCounts(details(input.details, errors), children, errors),
                taxResidence = errors.check("taxResidence") { residence(input.taxResidence) },
                children = children,
                spouse = reliefParties.spouse(input.spouse, errors),
                repairedHome = reliefParties.repairedHome(input.repairedHome, errors),
            )
        errors.throwIfAny()
        return result
    }

    private fun text(raw: String?): String? = PersonFields.text(raw)

    private fun name(raw: String?): String? = PersonFields.name(raw)

    private fun residence(raw: String?): String? = text(raw)?.also { if (it !in RESIDENCES) throw InvalidFieldValue("invalid_residence") }

    /** The counts the engine reads, from the children when there are any; a count that disagrees with them is an error. */
    private fun withChildCounts(
        details: Map<String, String>,
        children: List<ChildDetails>,
        errors: FieldErrors,
    ): Map<String, String> {
        if (children.isEmpty()) return details
        val counts = mapOf(CHILDREN to children.size.toString(), DISABLED to children.count { it.disabled }.toString())
        counts.forEach { (key, value) ->
            if (details[key] != null && details[key] != value) errors.add("details.$key", "children_count_mismatch")
        }
        return details + counts
    }

    /** Refunds are paid to a Bulgarian account, so any other country's IBAN is refused. */
    private fun bulgarianIban(raw: String): String {
        val iban = FieldValues.normalize("iban", raw) as String
        if (!iban.startsWith("BG")) throw InvalidFieldValue("iban_not_bulgarian")
        return iban
    }

    private fun email(value: String) {
        limit(value, MAX_EMAIL, "invalid_email")
        match(EMAIL, value, "invalid_email")
    }

    private fun limit(
        value: String,
        max: Int,
        code: String,
    ) {
        if (value.length > max || value.any { it.isISOControl() }) throw InvalidFieldValue(code)
    }

    private fun match(
        pattern: Regex,
        value: String,
        code: String,
    ) {
        if (!pattern.matches(value)) throw InvalidFieldValue(code)
    }

    private fun details(
        raw: Map<String, Any?>,
        errors: FieldErrors,
    ): Map<String, String> {
        val out = linkedMapOf<String, String>()
        raw.forEach { (key, value) ->
            if (FieldValues.isBlank(value)) return@forEach
            val kind = DETAIL_KINDS[key]
            if (kind == null) {
                errors.add("details.$key", "unknown_detail")
            } else {
                errors.check("details.$key") { detail(kind, value) }?.let { out[key] = it }
            }
        }
        val count = out[CHILDREN]?.toInt()
        val disabled = out[DISABLED]?.toInt()
        if (count != null && disabled != null && disabled > count) errors.add("details.$DISABLED", "exceeds_children_count")
        return out
    }

    private fun detail(
        kind: DetailKind,
        value: Any?,
    ): String =
        when (kind) {
            DetailKind.COUNT -> count(value)
            DetailKind.MONEY -> money(value)
        }

    private fun count(value: Any?): String {
        val n =
            when (value) {
                is Int -> value
                is Long -> value.takeIf { it in 0..MAX_COUNT }?.toInt()
                is String -> value.trim().toIntOrNull()
                else -> null
            }
        if (n == null || n !in 0..MAX_COUNT) throw InvalidFieldValue("invalid_count")
        return n.toString()
    }

    private fun money(value: Any?): String {
        val s =
            when (value) {
                is String -> value
                is Number -> BigDecimal(value.toString()).toPlainString()
                else -> throw InvalidFieldValue("invalid_money")
            }
        return FieldValues.normalize("money", s) as String
    }

    private enum class DetailKind { COUNT, MONEY }

    private companion object {
        const val CHILDREN = "children.count"
        const val DISABLED = "children.disabled_count"
        const val MAX_COUNT = 20
        const val MAX_ADDRESS = 300
        const val MAX_EMAIL = 254
        val RESIDENCES = setOf("BG", "EU_EEA")
        val PHONE = Regex("^\\+?[0-9][0-9 ()\\-]{4,19}$")
        val EMAIL = Regex("^[^@\\s]{1,64}@[^@\\s]+\\.[^@\\s]+$")

        /** The computation's `details` keys (contracts/computation/README.md, "Decisions during build"). */
        val DETAIL_KINDS: Map<String, DetailKind> =
            mapOf(
                CHILDREN to DetailKind.COUNT,
                DISABLED to DetailKind.COUNT,
                "relief.voluntary_pension" to DetailKind.MONEY,
                "relief.voluntary_insurance" to DetailKind.MONEY,
                "relief.donations.low" to DetailKind.MONEY,
                "relief.donations.mid" to DetailKind.MONEY,
                "relief.donations.high" to DetailKind.MONEY,
                "relief.mortgage.interest" to DetailKind.MONEY,
                "relief.mortgage.principal" to DetailKind.MONEY,
                "relief.pension_service" to DetailKind.MONEY,
                "relief.home_repair" to DetailKind.MONEY,
                "advance.freelance" to DetailKind.MONEY,
            )
    }
}
