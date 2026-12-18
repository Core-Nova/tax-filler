package bg.taxfiller.filing.config

import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.ApprovalLinkTokens
import bg.taxfiller.filing.model.LinkClaims
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.filing.repository.LinkDecisionRepository
import bg.taxfiller.filing.service.LinkDecisionStores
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
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.net.URI
import java.util.UUID

/**
 * AC07: the approval tokens identity-service issues after a managed client's link and code. They carry their own
 * audience (`taxfiller.filing.approval-links.audience`), so the shared bearer filter (audience `taxfiller-api`) refuses
 * them everywhere; only `/v1/approval-link/...` (public in the filter) reads them, through this verifier, with the same
 * signing keys and issuer.
 */
@Configuration
class ApprovalLinkConfig {
    @Bean
    fun approvalLinkTokens(
        @Value("\${taxfiller.security.jwks-uri}") jwksUri: String,
        @Value("\${taxfiller.security.issuer}") issuer: String,
        @Value("\${taxfiller.filing.approval-links.audience:taxfiller-approval-link}") audience: String,
    ): ApprovalLinkTokens {
        val source = JWKSourceBuilder.create<SecurityContext>(URI(jwksUri).toURL()).retrying(true).build()
        return NimbusApprovalLinkTokens(source, issuer, audience)
    }

    @Bean
    fun linkDecisionStores(
        decisions: LinkDecisionRepository,
        computations: ComputationRepository,
        events: CaseEventRecorder,
    ): LinkDecisionStores = LinkDecisionStores(decisions, computations, events)
}

/** [ApprovalLinkTokens] with Nimbus: RS256, the issuer, exactly this audience, unexpired, and every binding claim present. */
class NimbusApprovalLinkTokens(
    keys: JWKSource<SecurityContext>,
    issuer: String,
    audience: String,
) : ApprovalLinkTokens {
    private val processor =
        DefaultJWTProcessor<SecurityContext>().apply {
            jwsTypeVerifier = DefaultJOSEObjectTypeVerifier(JOSEObjectType.JWT, null)
            jwsKeySelector = JWSVerificationKeySelector(JWSAlgorithm.RS256, keys)
            jwtClaimsSetVerifier =
                DefaultJWTClaimsVerifier(
                    audience,
                    JWTClaimsSet.Builder().issuer(issuer).build(),
                    setOf("sub", "exp", "iat", "act", BINDING),
                )
        }

    override fun verify(token: String): LinkClaims? {
        val claims = runCatching { processor.process(token, null) }.getOrNull() ?: return null
        return runCatching { read(claims) }.getOrNull()
    }

    private fun read(claims: JWTClaimsSet): LinkClaims? {
        val binding = claims.getJSONObjectClaim(BINDING) ?: return null
        val actor = claims.getJSONObjectClaim("act")?.get("sub") as? String ?: return null
        val linkId = UUID.fromString(binding["id"] as String)
        if (actor != "$LINK_ACTOR$linkId") return null
        return LinkClaims(
            linkId = linkId,
            taxpayerId = UUID.fromString(claims.subject),
            caseId = UUID.fromString(binding["case"] as String),
            caseVersion = (binding["ver"] as Number).toInt(),
            preparationId = (binding["prep"] as String?)?.let(UUID::fromString),
            workspaceId = UUID.fromString(binding["ws"] as String),
            actor = actor,
            amr = claims.getStringListClaim("amr").orEmpty().toSet(),
        )
    }

    private companion object {
        const val BINDING = "apl"
        const val LINK_ACTOR = "link:"
    }
}
