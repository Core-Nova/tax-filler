package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.FirmSelfJoinRequest
import bg.taxfiller.identity.dto.SelfSignupDto
import bg.taxfiller.identity.model.InvalidOriginException
import bg.taxfiller.identity.model.SelfSignupDetails
import bg.taxfiller.identity.model.SignupOrigin
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * AF56: reads the `origin`, `displayName` and `newsConsent` of a sign-up. They arrive as raw JSON so that, with
 * `portal.self_signup` off, they are ignored exactly as unknown fields are (nothing about them is checked); with it on a
 * malformed one is 400 `invalid_origin` naming the field, never the value.
 */
@Component
class SelfSignupMapper {
    /** The origin of a sign-up; null when the request names none. */
    fun origin(
        origin: JsonNode?,
        displayName: JsonNode?,
        newsConsent: JsonNode?,
    ): SignupOrigin? {
        if (origin == null || origin.isNull) return null
        if (!origin.isObject || origin.path("kind").asText() != SignupOrigin.KIND_FIRM_PAGE) throw InvalidOriginException("origin.kind")
        return SignupOrigin(
            firmId = uuid(origin.path("firmId")) ?: throw InvalidOriginException("origin.firmId"),
            pageVersion = pageVersion(origin.path("pageVersion")),
            slug = slug(origin.path("slug")),
            displayName = displayName(displayName),
            newsConsent = newsConsent(newsConsent),
        )
    }

    /** The body of `POST /v1/firm-self-joins` (checked by its annotations): the firm and page version, no name. */
    fun join(body: FirmSelfJoinRequest): SignupOrigin =
        SignupOrigin(
            firmId = body.firmId!!,
            pageVersion = body.pageVersion!!,
            slug = body.slug,
            displayName = null,
            newsConsent = body.newsConsent ?: false,
        )

    fun toDto(details: SelfSignupDetails): SelfSignupDto =
        SelfSignupDto(details.signupId, details.userId, details.firmId, details.email, details.displayName, details.newsConsent)

    private fun uuid(node: JsonNode): UUID? = node.takeIf { it.isTextual }?.let { runCatching { UUID.fromString(it.asText()) }.getOrNull() }

    private fun pageVersion(node: JsonNode): Int {
        if (!node.isIntegralNumber || !node.canConvertToInt() || node.asInt() < 1) throw InvalidOriginException("pageVersion")
        return node.asInt()
    }

    private fun slug(node: JsonNode): String? {
        if (node.isMissingNode || node.isNull) return null
        val value = node.takeIf { it.isTextual }?.asText()
        if (value == null || !SignupOrigin.SLUG.matches(value)) throw InvalidOriginException("origin.slug")
        return value
    }

    private fun displayName(node: JsonNode?): String? {
        if (node == null || node.isNull) return null
        val value = node.takeIf { it.isTextual }?.asText()?.trim() ?: throw InvalidOriginException("displayName")
        if (value.length > SignupOrigin.MAX_DISPLAY_NAME || value.any { it.isISOControl() }) throw InvalidOriginException("displayName")
        return value.ifEmpty { null }
    }

    private fun newsConsent(node: JsonNode?): Boolean {
        if (node == null || node.isNull) return false
        if (!node.isBoolean) throw InvalidOriginException("newsConsent")
        return node.asBoolean()
    }
}
