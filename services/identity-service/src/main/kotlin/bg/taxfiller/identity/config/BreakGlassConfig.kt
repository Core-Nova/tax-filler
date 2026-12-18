package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.NotifyBreakGlassNotifier
import bg.taxfiller.identity.model.BreakGlassSession
import bg.taxfiller.identity.model.BreakGlassToken
import bg.taxfiller.identity.service.BreakGlassNotifier
import bg.taxfiller.identity.service.BreakGlassTokenIssuer
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.security.Role
import bg.taxfiller.security.TokenClaims
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm
import org.springframework.security.oauth2.jwt.JwsHeader
import org.springframework.security.oauth2.jwt.JwtClaimsSet
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.JwtEncoderParameters
import java.time.Clock
import java.time.Duration
import java.util.UUID

/**
 * The break-glass token (PV13): the support member's own `sub` and the SUPPORT role only, issued to the admin client,
 * the `amr` of the session that opened it, no scopes, and `bg` = `{id, ticket, sub}` naming the one user it covers.
 * Read-only follows from the SUPPORT bundle (only `case.read` and `document.read`, both under `breakGlass`).
 */
class JwtBreakGlassTokenIssuer(
    private val encoder: JwtEncoder,
    private val props: IdentityProperties,
    private val clock: Clock,
) : BreakGlassTokenIssuer {
    override fun issue(
        session: BreakGlassSession,
        amr: Set<String>,
        lifetime: Duration,
    ): BreakGlassToken {
        val now = clock.instant()
        val expires = now.plus(lifetime)
        val claims =
            JwtClaimsSet
                .builder()
                .issuer(props.issuer)
                .subject(session.requestedBy.toString())
                .audience(listOf(props.audience))
                .issuedAt(now)
                .notBefore(now)
                .expiresAt(expires)
                .id(UUID.randomUUID().toString())
                .claim("azp", props.clients.admin.id)
                .claim("scope", emptyList<String>())
                .claim("roles", listOf(Role.SUPPORT.name))
                .claim("amr", amr.sorted())
                .claim(
                    TokenClaims.BREAK_GLASS,
                    mapOf("id" to session.id.toString(), "ticket" to session.ticket, "sub" to session.targetUser.toString()),
                ).build()
        val jwt = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(), claims))
        return BreakGlassToken(jwt.tokenValue, expires)
    }
}

@Configuration
class BreakGlassConfig {
    @Bean
    fun breakGlassTokenIssuer(
        encoder: JwtEncoder,
        props: IdentityProperties,
    ): BreakGlassTokenIssuer = JwtBreakGlassTokenIssuer(encoder, props, Clock.systemUTC())

    @Bean
    fun breakGlassNotifier(
        @Qualifier("notifyPublisher") publisher: CommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): BreakGlassNotifier = NotifyBreakGlassNotifier(publisher, json, props)
}
