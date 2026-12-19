package bg.taxfiller.security

import com.nimbusds.jose.JOSEObjectType
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.jwk.source.JWKSource
import com.nimbusds.jose.jwk.source.JWKSourceBuilder
import com.nimbusds.jose.proc.DefaultJOSEObjectTypeVerifier
import com.nimbusds.jose.proc.JWSVerificationKeySelector
import com.nimbusds.jose.proc.SecurityContext
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.proc.DefaultJWTClaimsVerifier
import com.nimbusds.jwt.proc.DefaultJWTProcessor
import java.net.URI

class InvalidTokenException(
    message: String,
    cause: Throwable? = null,
) : RuntimeException(message, cause)

/**
 * Verifies access tokens issued by identity-service and turns them into a [Principal].
 * Only RS256 is accepted, the issuer must match, expiry is enforced and `aud` must name [audience] (people's tokens) or
 * [serviceAudience], this service's own name, which identity-service puts on a client-credentials token fetched for it
 * (P06). A token fetched for another service is refused.
 */
class TokenVerifier(
    jwkSource: JWKSource<SecurityContext>,
    private val issuer: String,
    private val audience: String,
    private val serviceAudience: String? = null,
) {
    private val processor =
        DefaultJWTProcessor<SecurityContext>().apply {
            jwsTypeVerifier = DefaultJOSEObjectTypeVerifier(JOSEObjectType.JWT, JOSEObjectType("at+jwt"), null)
            jwsKeySelector = JWSVerificationKeySelector(JWSAlgorithm.RS256, jwkSource)
            jwtClaimsSetVerifier =
                DefaultJWTClaimsVerifier(
                    setOfNotNull(audience, serviceAudience?.takeIf(String::isNotBlank)),
                    JWTClaimsSet.Builder().issuer(issuer).build(),
                    setOf("sub", "exp", "iat"),
                    null,
                )
        }

    // fail closed: whatever the processor throws (parse, signature, claims, key fetch) means the token is rejected
    @Suppress("TooGenericExceptionCaught")
    fun verify(token: String): Principal {
        val claims =
            try {
                processor.process(token, null)
            } catch (e: Exception) {
                // never include the token itself in the message
                throw InvalidTokenException("token rejected: ${e.javaClass.simpleName}", e)
            }
        return TokenClaims.principal(claims.claims)
    }

    companion object {
        /** Verifier that fetches and caches the signing keys from identity-service. */
        fun remote(
            jwksUri: String,
            issuer: String,
            audience: String,
            serviceAudience: String? = null,
        ): TokenVerifier {
            val source =
                JWKSourceBuilder
                    .create<SecurityContext>(URI(jwksUri).toURL())
                    .retrying(true)
                    .build()
            return TokenVerifier(source, issuer, audience, serviceAudience)
        }
    }
}
