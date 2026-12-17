package bg.taxfiller.identity.config

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.crypto.keygen.Base64StringKeyGenerator
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.core.OAuth2RefreshToken
import org.springframework.security.oauth2.core.OAuth2Token
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import org.springframework.security.oauth2.server.authorization.token.DelegatingOAuth2TokenGenerator
import org.springframework.security.oauth2.server.authorization.token.JwtEncodingContext
import org.springframework.security.oauth2.server.authorization.token.JwtGenerator
import org.springframework.security.oauth2.server.authorization.token.OAuth2AccessTokenGenerator
import org.springframework.security.oauth2.server.authorization.token.OAuth2RefreshTokenGenerator
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenContext
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenCustomizer
import org.springframework.security.oauth2.server.authorization.token.OAuth2TokenGenerator
import java.time.Clock
import java.util.Base64

/**
 * The refresh tokens of a public client (the phone app, G10). Spring Authorization Server's own generator never issues one
 * to a public client; the app keeps its token in the platform's secure store and it rotates on every use with reuse detection
 * (D10), as the BFF's does. Confidential clients get Spring's generator unchanged.
 */
class PublicClientRefreshTokenGenerator(
    private val clock: Clock = Clock.systemUTC(),
) : OAuth2TokenGenerator<OAuth2RefreshToken> {
    private val confidential = OAuth2RefreshTokenGenerator()
    private val keys = Base64StringKeyGenerator(Base64.getUrlEncoder().withoutPadding(), KEY_BYTES)

    override fun generate(context: OAuth2TokenContext): OAuth2RefreshToken? {
        if (context.tokenType != OAuth2TokenType.REFRESH_TOKEN) return null
        val client = context.registeredClient
        if (!PublicClientRequestProvider.isPublic(client)) return confidential.generate(context)
        if (AuthorizationGrantType.REFRESH_TOKEN !in client.authorizationGrantTypes) return null
        // the wall clock, as Spring's own tokens: the store's expiry checks use it too
        val issuedAt = clock.instant()
        return OAuth2RefreshToken(keys.generateKey(), issuedAt, issuedAt.plus(client.tokenSettings.refreshTokenTimeToLive))
    }

    private companion object {
        /** As Spring's generator: 96 random bytes. */
        const val KEY_BYTES = 96
    }
}

/** The token generator Spring Authorization Server would build itself, with [PublicClientRefreshTokenGenerator] for refresh tokens. */
@Configuration
class TokenGeneratorConfig {
    @Bean
    fun tokenGenerator(
        encoder: JwtEncoder,
        claims: OAuth2TokenCustomizer<JwtEncodingContext>,
    ): OAuth2TokenGenerator<OAuth2Token> {
        val jwt = JwtGenerator(encoder).apply { setJwtCustomizer(claims) }
        return DelegatingOAuth2TokenGenerator(jwt, OAuth2AccessTokenGenerator(), PublicClientRefreshTokenGenerator())
    }
}
