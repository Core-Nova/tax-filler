package bg.taxfiller.notification.dto

/** One category of e-mail as the settings screen shows it; `optional` false means it always arrives. */
data class EmailCategoryDto(
    val category: String,
    val optional: Boolean,
    val enabled: Boolean,
)

/** `GET|PUT /v1/email-preferences`. */
data class EmailPreferencesDto(
    val categories: List<EmailCategoryDto>,
)

/** One switch in `PUT /v1/email-preferences`. */
data class EmailCategoryChangeDto(
    val category: String,
    val enabled: Boolean,
)

/** `PUT /v1/email-preferences`: categories left out stay as they are. */
data class EmailPreferencesUpdateDto(
    val settings: List<EmailCategoryChangeDto> = emptyList(),
)

/** `GET /v1/email/unsubscribe/{token}`: what the link is for. Names the category only, never the account. */
data class UnsubscribeDto(
    val category: String,
    val subscribed: Boolean,
)
