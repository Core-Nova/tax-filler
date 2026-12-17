package bg.taxfiller.billing.client

import bg.taxfiller.billing.client.FakePaymentProvider.Companion.text
import bg.taxfiller.billing.model.ChargeNotice
import bg.taxfiller.billing.model.MethodDetails
import bg.taxfiller.billing.model.ProviderNotice
import bg.taxfiller.billing.model.SetupNotice
import bg.taxfiller.billing.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID

/**
 * The fake provider's setup and charge notices (AF40). Only display hints and the provider's token are read; a
 * `last4` that is not exactly four digits is refused, so a card number can never be stored by mistake.
 */
internal object FakeNotices {
    private const val SETUP_ID = "setupId"
    private const val CHARGE_ID = "chargeId"
    private const val METHOD = "method"
    private const val TOKEN = "token"
    private const val LAST4 = "last4"
    private const val BRAND = "brand"
    private const val EXP_MONTH = "expMonth"
    private const val EXP_YEAR = "expYear"
    private const val MANDATE = "mandateReference"
    private const val AT = "at"
    private const val FAILURE = "failureCode"
    private val TOKEN_SHAPE = Regex("^[A-Za-z0-9_-]{1,100}$")
    private val LAST4_SHAPE = Regex("^[0-9]{4}$")

    // the SEPA mandate reference: up to 35 characters of the SEPA set
    private val MANDATE_SHAPE = Regex("^[A-Za-z0-9+?/:().,' -]{1,35}$")
    private val BRANDS = setOf("visa", "mastercard", "amex", "other")
    private val YEARS = 2000..2100
    private const val MAX_CODE = 40

    fun setup(
        node: JsonNode,
        eventId: String,
        type: String,
    ): SetupNotice {
        val setupId = uuid(node, SETUP_ID)
        val details = if (type == ProviderNotice.SETUP_SUCCEEDED) details(node.path(METHOD)) else null
        return SetupNotice(eventId, type, setupId, details)
    }

    fun charge(
        node: JsonNode,
        eventId: String,
        type: String,
    ): ChargeNotice {
        val chargeId = uuid(node, CHARGE_ID)
        val at = text(node, AT)?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: throw ValidationFailedException(AT, "invalid")
        val failure = text(node, FAILURE)?.takeIf { it.length <= MAX_CODE }
        return ChargeNotice(eventId, type, chargeId, at, failure)
    }

    private fun details(method: JsonNode): MethodDetails {
        val token = text(method, TOKEN)?.takeIf { TOKEN_SHAPE.matches(it) } ?: throw ValidationFailedException("$METHOD.$TOKEN", "invalid")
        val last4 = text(method, LAST4)?.takeIf { LAST4_SHAPE.matches(it) } ?: throw ValidationFailedException("$METHOD.$LAST4", "invalid")
        val brand = text(method, BRAND)?.lowercase()?.let { if (it in BRANDS) it else "other" }
        val month =
            method
                .path(EXP_MONTH)
                .takeIf { it.isInt }
                ?.asInt()
                ?.takeIf { it in 1..12 }
        val year =
            method
                .path(EXP_YEAR)
                .takeIf { it.isInt }
                ?.asInt()
                ?.takeIf { it in YEARS }
        val mandate = text(method, MANDATE)
        if (mandate != null && !MANDATE_SHAPE.matches(mandate)) throw ValidationFailedException("$METHOD.$MANDATE", "invalid")
        return MethodDetails(token, last4, brand, month, year, mandate)
    }

    private fun uuid(
        node: JsonNode,
        field: String,
    ): UUID =
        text(node, field)?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: throw ValidationFailedException(field, "invalid")
}
