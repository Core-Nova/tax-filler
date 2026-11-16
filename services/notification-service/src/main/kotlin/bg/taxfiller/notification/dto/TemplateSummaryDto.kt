package bg.taxfiller.notification.dto

/** One entry of the development template list. */
data class TemplateSummaryDto(
    val name: String,
    val locales: List<String>,
    val params: List<ParamDto>,
)

data class ParamDto(
    val name: String,
    val kind: String,
)
