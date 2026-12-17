package bg.taxfiller.engine.dto

/**
 * Answer of `GET /v1/{country}/{year}/ui` (CY18): the country wording of the app's screens, from the `ui` section of the
 * pack's `messages.yaml` (the tax authority's name, the personal identifier's name, the numbers of the forms). `messages`
 * is language, then key (`details.pid`); a pack without the section answers an empty map and the client keeps its own words.
 */
data class PackUiResponse(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val messages: Map<String, Map<String, String>>,
)
