package bg.taxfiller.identity

import bg.taxfiller.identity.repository.CustodyRepository
import bg.taxfiller.identity.repository.WorkspaceRepository
import bg.taxfiller.security.Role
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DecisionContext
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.security.authz.RelationshipKind
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subjects
import com.fasterxml.jackson.databind.JsonNode
import com.nimbusds.jwt.SignedJWT
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.post
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** Custody set by the test: managed taxpayers do not exist yet (AC06), so nothing in the service writes it. */
class FakeCustody : CustodyRepository {
    val held = ConcurrentHashMap<UUID, UUID>()

    override fun workspaceOf(taxpayerId: UUID): UUID? = held[taxpayerId]
}

@TestConfiguration
class CustodyTestBeans {
    @Bean
    @Primary
    fun fakeCustody(): FakeCustody = FakeCustody()
}

/** AC05 with `identity.custodian_exchange` on: the custodian token exchange, through the real token endpoint. */
@Import(CustodyTestBeans::class)
class CustodianExchangeTest : IdentityTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun custodianExchange(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.identity.flags.enabled") { "identity.custodian_exchange" }
        }
    }

    @Autowired lateinit var custody: FakeCustody

    @Autowired lateinit var workspaces: WorkspaceRepository

    @Autowired lateinit var decider: PolicyDecider

    /** The BFF exchanging the person's token for one acting for managed taxpayer [taxpayerId]. */
    private fun exchange(
        person: JsonNode,
        taxpayerId: UUID,
        workspaceId: UUID? = null,
        scope: String? = null,
    ): ResultActionsDsl =
        mvc.post("/oauth2/token") {
            with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
            param("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange")
            param("subject_token", person["access_token"].asText())
            param("subject_token_type", "urn:ietf:params:oauth:token-type:access_token")
            param("taxpayer_id", taxpayerId.toString())
            workspaceId?.let { param("workspace_id", it.toString()) }
            scope?.let { param("scope", it) }
        }

    private fun refusedWith(
        result: ResultActionsDsl,
        reason: String,
    ) {
        result.andExpect {
            status { isBadRequest() }
            jsonPath("$.error") { value("invalid_grant") }
            jsonPath("$.error_description") { value(reason) }
        }
    }

    /** An accountant-tier person with their own workspace: (id, tokens, workspace). */
    private fun accountant(): Triple<UUID, JsonNode, UUID> {
        val (id, email) = createUser(Role.ACCOUNTANT)
        return Triple(id, bffTokens(email), workspaces.ownOf(id)!!)
    }

    private fun lastDecision(taxpayerId: UUID): JsonNode =
        jdbc
            .sql("select payload::text from outbox_event where subject = 'audit.decision.v1' and payload->>'resourceId' = ?")
            .param(taxpayerId.toString())
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }
            .last()

    @Test
    fun `a custodian token names the taxpayer, the person and the workspace, and nothing of a grant`() {
        val (id, tokens, ws) = accountant()
        val taxpayer = UUID.randomUUID()
        custody.held[taxpayer] = ws
        val result = body(exchange(tokens, taxpayer).andExpect { status { isOk() } })
        result["refresh_token"] shouldBe null
        val claims = SignedJWT.parse(result["access_token"].asText()).jwtClaimsSet
        claims.subject shouldBe taxpayer.toString()
        claims.getClaim("act") shouldBe mapOf("sub" to id.toString(), "tier" to "accountant")
        claims.getStringClaim("ws") shouldBe ws.toString()
        claims.getStringListClaim("scope") shouldContainExactly
            listOf("case:create", "case:read", "case:write", "documents:read", "documents:write", "filing:prepare")
        claims.getStringListClaim("roles") shouldBe emptyList()
        claims.getStringClaim("azp") shouldBe props.clients.bff.id
        listOf("delegation_id", "tax_years", "countries", "grant_exp", "ws_roles", "tier").forEach { claims.getClaim(it) shouldBe null }
        (claims.expirationTime.time - claims.issueTime.time) shouldBe 5 * 60 * 1000L
        val record = lastDecision(taxpayer)
        record["permission"].asText() shouldBe "workspace.read"
        record["relationship"].asText() shouldBe "custodian"

        // the token decides as the catalogue's custodian (vectors: custodian-a on managed-case-a, managed-doc-b)
        val subject = Subjects.of(TokenClaims.principal(claims.claims))
        val case =
            Resource(
                type = "case",
                id = "case-a-1",
                owner = taxpayer.toString(),
                workspace = ws.toString(),
                taxYear = 2026,
                country = "BG",
            )
        decider
            .decide(
                subject,
                Permission.CASE_READ,
                case,
                DecisionContext(clock),
            ).shouldBeInstanceOf<Decision.Allow>()
            .relationship shouldBe
            RelationshipKind.CUSTODIAN
        decider.decide(subject, Permission.FILING_APPROVE, case, DecisionContext(clock)) shouldBe
            Decision.Deny(DenyReason.OWNER_IN_PERSON_REQUIRED)
        decider.decide(subject, Permission.CASE_READ, case.copy(workspace = UUID.randomUUID().toString()), DecisionContext(clock)) shouldBe
            Decision.Deny(DenyReason.WORKSPACE_MISMATCH)
    }

    @Test
    fun `a taxpayer in nobody's custody, or in another workspace's, is refused`() {
        val (_, tokens, _) = accountant()
        val (_, _, otherWs) = accountant()
        refusedWith(exchange(tokens, UUID.randomUUID()), "not_found")
        val elsewhere = UUID.randomUUID()
        custody.held[elsewhere] = otherWs
        refusedWith(exchange(tokens, elsewhere), "workspace_mismatch")
        // naming the other workspace does not help: the person is not its member, so the request names no workspace
        refusedWith(exchange(tokens, elsewhere, workspaceId = otherWs), "not_found")
        lastDecision(elsewhere)["reason"].asText() shouldBe "not_found"
    }

    @Test
    fun `the personal tier is refused with tier_required, also with a workspace kept from before`() {
        val (_, email) = createUser()
        val taxpayer = UUID.randomUUID()
        refusedWith(exchange(bffTokens(email), taxpayer), "tier_required")
        val (former, formerTokens, ws) = accountant()
        custody.held[taxpayer] = ws
        jdbc.sql("update app_user set tier = 'personal' where id = ?").param(former).update()
        refusedWith(exchange(formerTokens, taxpayer), "tier_required")
    }

    @Test
    fun `scopes outside the custodian bundle, oneself and delegated subject tokens are refused`() {
        val (id, tokens, ws) = accountant()
        val taxpayer = UUID.randomUUID()
        custody.held[taxpayer] = ws
        refusedWith(exchange(tokens, taxpayer, scope = "case:read filing:submit"), "permission_missing")
        val narrow = body(exchange(tokens, taxpayer, scope = "case:read").andExpect { status { isOk() } })
        SignedJWT.parse(narrow["access_token"].asText()).jwtClaimsSet.getStringListClaim("scope") shouldContainExactly listOf("case:read")
        refusedWith(exchange(tokens, id), "not_found")
        refusedWith(exchange(narrow, taxpayer), "subject_token_invalid")
    }

    @Test
    fun `a request naming both a grant and a taxpayer is malformed`() {
        val (_, tokens, _) = accountant()
        mvc
            .post("/oauth2/token") {
                with(httpBasic(props.clients.bff.id, props.clients.bff.secret!!))
                param("grant_type", "urn:ietf:params:oauth:grant-type:token-exchange")
                param("subject_token", tokens["access_token"].asText())
                param("subject_token_type", "urn:ietf:params:oauth:token-type:access_token")
                param("taxpayer_id", UUID.randomUUID().toString())
                param("delegation_id", UUID.randomUUID().toString())
            }.andExpect {
                status { isBadRequest() }
                jsonPath("$.error") { value("invalid_request") }
            }
    }

    private fun body(result: ResultActionsDsl): JsonNode = json.readTree(result.andReturn().response.contentAsString)
}
