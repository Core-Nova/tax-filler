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
 * Only RS256 is accepted, the issuer and audience must match, and expiry is enforced.
 */
class TokenVerifier(
    jwkSource: JWKSource<SecurityContext>,
    private val issuer: String,
    private val audience: String,
) {
    private val processor =
        DefaultJWTProcessor<SecurityContext>().apply {
            jwsTypeVerifier = DefaultJOSEObjectTypeVerifier(JOSEObjectType.JWT, JOSEObjectType("at+jwt"), null)
            jwsKeySelector = JWSVerificationKeySelector(JWSAlgorithm.RS256, jwkSource)
            jwtClaimsSetVerifier =
                DefaultJWTClaimsVerifier(
                    audience,
                    JWTClaimsSet.Builder().issuer(issuer).build(),
                    setOf("sub", "exp", "iat"),
                )
        }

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
        ): TokenVerifier {
            val source =
                JWKSourceBuilder
                    .create<SecurityContext>(URI(jwksUri).toURL())
                    .retrying(true)
                    .build()
            return TokenVerifier(source, issuer, audience)
        }
    }
}
