package bg.taxfiller.notification.dto

import java.time.Instant

/** `GET|PUT /v1/notifications/preferences/texts` (AF21): the Viber opt-in and the stop, never the number. */
data class TextSettingsDto(
    val viberOptIn: Boolean,
    val stopped: Boolean,
    val hasPhone: Boolean,
)

/** What may change: either or both; `stopped: false` is the way to opt in again after a STOP. */
data class TextSettingsUpdateDto(
    val viberOptIn: Boolean? = null,
    val stopped: Boolean? = null,
)

/** One channel's texts of the month: counts, and the amount as a decimal string in [currency]. */
data class TextCostLineDto(
    val channel: String,
    val messages: Int,
    val segments: Int,
    val amount: String,
    val currency: String,
)

/** `GET /v1/notifications/text-costs`: the active firm's texts of one month (Europe/Sofia). */
data class TextCostsDto(
    val month: String,
    val from: Instant,
    val until: Instant,
    val lines: List<TextCostLineDto>,
)
