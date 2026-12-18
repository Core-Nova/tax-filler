package bg.taxfiller.identity.config

import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jwt.Jwt

/** Accepts only a token whose `aud` names one of [accepted] (P06: a machine token for another service is refused). */
class AudienceRequired(
    private val accepted: Set<String>,
) : OAuth2TokenValidator<Jwt> {
    override fun validate(token: Jwt): OAuth2TokenValidatorResult =
        if (token.audience.orEmpty().any { it in accepted }) {
            OAuth2TokenValidatorResult.success()
        } else {
            OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token", "This token is not for this service", null))
        }
}

/** identity-service's own audience: the `aud` of a machine token fetched for it (scope contact-points:read, P06). */
const val OWN_AUDIENCE = "identity-service"

/** Refuses a token whose audience is [audience] (AC07: the approval token is for filing-service only). */
class ApprovalAudienceRefused(
    private val audience: String,
) : OAuth2TokenValidator<Jwt> {
    override fun validate(token: Jwt): OAuth2TokenValidatorResult =
        if (audience in token.audience.orEmpty()) {
            OAuth2TokenValidatorResult.failure(OAuth2Error("invalid_token", "This token is not for this service", null))
        } else {
            OAuth2TokenValidatorResult.success()
        }
}
