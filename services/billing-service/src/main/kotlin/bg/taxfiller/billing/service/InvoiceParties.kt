package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.BillingSettings
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.IssuerDetailsMissingException
import bg.taxfiller.billing.model.NoVatReasonRequiredException
import bg.taxfiller.billing.model.RecipientDetailsMissingException
import bg.taxfiller.billing.model.VatNotRegisteredException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal

/**
 * The two parties of a document as they are written on it when it is issued (ЗДДС чл. 114, ал. 1, т. 4 and 5; V50), and
 * the VAT of its lines against the firm's own registration. The firm's details come from its billing settings, the
 * client's from the draft or the request: this service has no other source for either. Copied, so a later change of the
 * settings never changes an issued document.
 */
class InvoiceParties(
    private val json: ObjectMapper,
) {
    /** The firm's details now: 422 `issuer_details_missing` while one is not stated (the VAT number only when registered). */
    fun issuer(settings: BillingSettings): ObjectNode {
        val firm = settings.issuer
        val registered = settings.vatRegistered
        val missing =
            listOfNotNull(
                NAME.takeIf { firm.name == null },
                ADDRESS.takeIf { firm.address == null },
                NUMBER.takeIf { firm.identificationNumber == null },
                VAT_REGISTERED.takeIf { registered == null },
                VAT_NUMBER.takeIf { registered == true && firm.vatNumber == null },
            )
        if (missing.isNotEmpty()) throw IssuerDetailsMissingException(missing)
        val party =
            json
                .createObjectNode()
                .put(NAME, firm.name)
                .put(ADDRESS, firm.address)
                .put(NUMBER, firm.identificationNumber)
        if (registered == true) party.put(VAT_NUMBER, firm.vatNumber)
        return party
    }

    /**
     * The client's details: the ones [stated] in the request, else the ones [data] carries. 422
     * `recipient_details_missing` without a name, an address or (unless they are a private individual) an identification number.
     */
    fun recipient(
        data: JsonNode,
        stated: ObjectNode?,
    ): ObjectNode {
        val party = stated ?: (data.get(InvoiceKind.RECIPIENT) as? ObjectNode) ?: json.createObjectNode()
        val needed = if (party.path(INDIVIDUAL).asBoolean(false)) listOf(NAME, ADDRESS) else listOf(NAME, ADDRESS, NUMBER)
        val missing = needed.filter { party.path(it).asText("").isBlank() }
        if (missing.isNotEmpty()) throw RecipientDetailsMissingException(missing)
        return party.deepCopy()
    }

    /**
     * A copy of [data] whose lines without VAT all name the ground (the firm's own from the settings when it is not
     * registered and the line names none): 422 `no_vat_reason_required`, or `vat_not_registered` for a line with VAT of
     * a firm that is not registered.
     */
    fun vatChecked(
        data: ObjectNode,
        settings: BillingSettings,
    ): ObjectNode {
        val checked = withReasons(data, settings)
        val lines = checked.path(InvoiceKind.LINES).toList()
        val charged = lines.indices.filter { rateOf(lines[it]).signum() > 0 }
        if (settings.vatRegistered == false && charged.isNotEmpty()) throw VatNotRegisteredException(charged)
        val silent = lines.indices.filter { it !in charged && !lines[it].path(InvoiceLines.NO_VAT_REASON).isTextual }
        if (silent.isNotEmpty()) throw NoVatReasonRequiredException(silent)
        return checked
    }

    /** A copy of [data] with the firm's ground on its lines without VAT that name none, when the firm is not registered. */
    fun withReasons(
        data: ObjectNode,
        settings: BillingSettings,
    ): ObjectNode {
        val copy = data.deepCopy()
        val reason = settings.noVatReason?.takeIf { settings.vatRegistered == false } ?: return copy
        copy
            .path(InvoiceKind.LINES)
            .filterIsInstance<ObjectNode>()
            .filter { rateOf(it).signum() == 0 && !it.has(InvoiceLines.NO_VAT_REASON) }
            .forEach { it.put(InvoiceLines.NO_VAT_REASON, reason) }
        return copy
    }

    private fun rateOf(line: JsonNode): BigDecimal = decimalIn(line, InvoiceLines.VAT_RATE)

    private companion object {
        const val NAME = "name"
        const val ADDRESS = "address"
        const val NUMBER = "identificationNumber"
        const val VAT_NUMBER = "vatNumber"
        const val VAT_REGISTERED = "vatRegistered"
        const val INDIVIDUAL = "individual"
    }
}
