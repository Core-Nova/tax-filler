package bg.taxfiller.notification.dto

/** `GET /v1/admin/templates` (contracts/openapi/notification.yaml `AdminTemplateList`). */
data class AdminTemplateListDto(
    val items: List<AdminTemplateDto>,
)

/** One template: its key, category, languages and the parameters with their synthetic sample values. */
data class AdminTemplateDto(
    val name: String,
    val category: String,
    val locales: List<String>,
    val params: List<AdminParamDto>,
)

data class AdminParamDto(
    val name: String,
    val kind: String,
    val sample: String,
)

/** `GET /v1/admin/templates/{name}/{locale}`: the rendered sample mail, never a real person's values. */
data class AdminTemplatePreviewDto(
    val name: String,
    val locale: String,
    val subject: String,
    val html: String,
    val text: String,
)

/** `POST /v1/admin/templates/{name}/{locale}/test-send`: the mail went to the caller's own address (not echoed). */
data class AdminTestSendDto(
    val name: String,
    val locale: String,
    val status: String,
)
