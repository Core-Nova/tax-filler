package bg.taxfiller.identity.config

import bg.taxfiller.identity.ApprovalLinkNotifier
import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.NotifyApprovalLinkNotifier
import bg.taxfiller.identity.entity.ApprovalLinkEntity
import bg.taxfiller.identity.model.ApprovalToken
import bg.taxfiller.identity.repository.ApprovalLinkRepository
import bg.taxfiller.identity.repository.JdbcApprovalLinkRepository
import bg.taxfiller.identity.repository.ManagedClientRepository
import bg.taxfiller.identity.service.ApprovalLinkStores
import bg.taxfiller.identity.service.ApprovalTokenIssuer
import bg.taxfiller.identity.service.SecretCipher
import bg.taxfiller.messaging.JetStreamCommandPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm
import org.springframework.security.oauth2.jwt.JwsHeader
import org.springframework.security.oauth2.jwt.JwtClaimsSet
import org.springframework.security.oauth2.jwt.JwtEncoder
import org.springframework.security.oauth2.jwt.JwtEncoderParameters
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Wiring of client approval by one-time link (AC07): the table, the mails and the approval token. */
@Configuration
class ApprovalLinkConfig {
    @Bean
    fun approvalLinkRepository(jdbc: JdbcClient): ApprovalLinkRepository = JdbcApprovalLinkRepository(jdbc)

    @Bean
    fun approvalLinkNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): ApprovalLinkNotifier = NotifyApprovalLinkNotifier(publisher, json, props)

    @Bean
    fun approvalLinkStores(
        clients: ManagedClientRepository,
        links: ApprovalLinkRepository,
        cipher: SecretCipher,
        notifier: ApprovalLinkNotifier,
    ): ApprovalLinkStores = ApprovalLinkStores(clients, links, cipher, notifier)

    @Bean
    fun approvalTokenIssuer(
        encoder: JwtEncoder,
        props: IdentityProperties,
    ): ApprovalTokenIssuer = JwtApprovalTokenIssuer(encoder, props)
}

/**
 * The approval token of a used link (AC07). `aud` is only `taxfiller.identity.approval-links.audience`: every other
 * service verifies `taxfiller-api` and refuses it, identity's own resource server refuses it too (`SecurityConfig`). `sub`
 * is the managed taxpayer, `act.sub` is `link:<link id>` (the approval is the taxpayer's, made through the link, so the
 * audit names the link), `amr` `["link", "otp"]`, no roles, scopes or `ws`, and claim `apl` the binding
 * (`id`, `case`, `ver`, `prep`, `ws`). Lives `token-minutes`, never past the link's own end.
 */
class JwtApprovalTokenIssuer(
    private val encoder: JwtEncoder,
    private val props: IdentityProperties,
) : ApprovalTokenIssuer {
    override fun issue(
        link: ApprovalLinkEntity,
        now: Instant,
    ): ApprovalToken {
        val expires = minOf(now.plus(Duration.ofMinutes(props.approvalLinks.tokenMinutes)), link.expiresAt)
        val binding =
            buildMap {
                put("id", link.id.toString())
                put("case", link.caseId.toString())
                put("ver", link.caseVersion)
                put("ws", link.workspaceId.toString())
                link.preparationId?.let { put("prep", it.toString()) }
            }
        val claims =
            JwtClaimsSet
                .builder()
                .issuer(props.issuer)
                .subject(link.taxpayerId.toString())
                .audience(listOf(props.approvalLinks.audience))
                .issuedAt(now)
                .notBefore(now)
                .expiresAt(expires)
                .id(UUID.randomUUID().toString())
                .claim("act", mapOf("sub" to "$LINK_ACTOR${link.id}"))
                .claim("amr", listOf("link", "otp"))
                .claim("roles", emptyList<String>())
                .claim("scope", emptyList<String>())
                .claim(BINDING_CLAIM, binding)
                .build()
        val jwt = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(), claims))
        return ApprovalToken(jwt.tokenValue, expires)
    }

    companion object {
        const val BINDING_CLAIM = "apl"
        const val LINK_ACTOR = "link:"
    }
}
