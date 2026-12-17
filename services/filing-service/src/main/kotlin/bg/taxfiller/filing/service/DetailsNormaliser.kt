package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.DetailsInput
import bg.taxfiller.filing.model.DisabilityDecision
import bg.taxfiller.filing.model.HomeAddress
import bg.taxfiller.filing.model.Identifiers
import bg.taxfiller.filing.model.OtherParent
import bg.taxfiller.filing.model.SpouseDetails
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.jurisdiction.DetailFieldType
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.IdentifierKind
import java.math.BigDecimal
import java.time.LocalDate

/**
 * Puts details the country's adapter found valid in the form that is stored: texts trimmed and blank ones dropped,
 * identifiers in their scheme's normalised form (the country's [Identifiers]), dates as ISO text, the computation inputs
 * by their type in the pack's details schema (counts as whole numbers, amounts with two places, both as text), and a
 * group with nothing in it dropped. When children are listed, the counts the engine reads follow from them (the adapter
 * already refused counts that disagree).
 */
internal class DetailsNormaliser(
    private val schema: DetailsSchema,
    private val ids: Identifiers,
) {
    fun normalise(input: DetailsInput): TaxpayerDetails {
        val children = input.children.orEmpty().map(::child)
        return TaxpayerDetails(
            firstName = text(input.firstName),
            middleName = text(input.middleName),
            lastName = text(input.lastName),
            egn = id(IdentifierKind.PERSONAL_ID, input.egn),
            iban = id(IdentifierKind.IBAN, input.iban),
            address = text(input.address),
            phone = text(input.phone),
            email = text(input.email),
            details = withChildCounts(inputs(input.details), children),
            taxResidence = text(input.taxResidence),
            children = children,
            spouse = input.spouse?.let(::spouse)?.takeUnless { it == SpouseDetails() },
            repairedHome = input.repairedHome?.let(::home)?.takeUnless { it == HomeAddress() },
        )
    }

    private fun child(c: ChildDetails) =
        ChildDetails(
            firstName = text(c.firstName),
            middleName = text(c.middleName),
            lastName = text(c.lastName),
            personalId = id(IdentifierKind.PERSONAL_ID, c.personalId),
            birthDate = date(c.birthDate),
            residence = text(c.residence),
            role = text(c.role),
            notInStateCare = c.notInStateCare,
            disabled = c.disabled,
            disabilityDecision =
                c.disabilityDecision
                    ?.let { DisabilityDecision(text(it.number), date(it.date), date(it.validUntil)) }
                    ?.takeUnless { it == DisabilityDecision() },
            otherParent =
                c.otherParent
                    ?.let {
                        OtherParent(
                            text(it.firstName),
                            text(it.middleName),
                            text(it.lastName),
                            id(IdentifierKind.PERSONAL_ID, it.personalId),
                        )
                    }?.takeUnless { it == OtherParent() },
        )

    private fun spouse(s: SpouseDetails) =
        SpouseDetails(
            text(s.firstName),
            text(s.middleName),
            text(s.lastName),
            id(IdentifierKind.PERSONAL_ID, s.personalId),
            text(s.loanSignedBy),
        )

    private fun home(h: HomeAddress) =
        HomeAddress(text(h.region), text(h.municipality), text(h.settlement), text(h.postcode), text(h.street))

    /** The computation inputs the schema's `details` group lists, by their type; blank ones dropped. */
    private fun inputs(raw: Map<String, Any?>): Map<String, String> {
        val types =
            schema
                .field(DETAILS)
                ?.fields
                .orEmpty()
                .associate { it.key to it.type }
        val out = linkedMapOf<String, String>()
        raw.forEach { (key, value) ->
            val type = types[key]
            if (type != null && !isBlank(value)) out[key] = input(type, value)
        }
        return out
    }

    private fun input(
        type: DetailFieldType,
        value: Any?,
    ): String =
        when (type) {
            DetailFieldType.COUNT ->
                value
                    .toString()
                    .trim()
                    .toInt()
                    .toString()
            DetailFieldType.MONEY -> BigDecimal(value.toString().trim()).setScale(2).toPlainString()
            else -> value.toString().trim()
        }

    /** The counts of the children the engine reads, when the schema has them and children are listed. */
    private fun withChildCounts(
        details: Map<String, String>,
        children: List<ChildDetails>,
    ): Map<String, String> {
        val inputs = schema.field(DETAILS)
        if (children.isEmpty() || inputs?.field(CHILDREN) == null) return details
        val counts = mapOf(CHILDREN to children.size.toString(), DISABLED to children.count { it.disabled }.toString())
        return details + counts.filterKeys { inputs.field(it) != null }
    }

    private fun text(raw: String?): String? = raw?.trim()?.ifEmpty { null }

    private fun date(raw: String?): String? = text(raw)?.let { LocalDate.parse(it).toString() }

    private fun id(
        kind: IdentifierKind,
        raw: String?,
    ): String? = text(raw)?.let { ids.normalise(kind, it) ?: it }

    private fun isBlank(value: Any?): Boolean = value == null || (value is String && value.isBlank())

    private companion object {
        const val DETAILS = "details"

        /** The computation inputs that count the listed children (contracts/computation/README.md). */
        const val CHILDREN = "children.count"
        const val DISABLED = "children.disabled_count"
    }
}
