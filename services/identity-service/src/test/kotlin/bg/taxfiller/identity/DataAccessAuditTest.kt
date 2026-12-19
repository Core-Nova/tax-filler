package bg.taxfiller.identity

import bg.taxfiller.identity.repository.ContactPointRepository
import bg.taxfiller.identity.service.ContactPointService
import bg.taxfiller.security.Role
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.DecisionAudit
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.web.AuditUnavailableException
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.util.UUID

/**
 * O02: identity-service records every read or change of another person's account as one decision record whose `owner`
 * is that person, so audit-service lists it under "who saw my data": notification-service reading where an account can
 * be reached, and a staff member acting on one account. A contact read whose record is lost is refused.
 */
class DataAccessAuditTest : IdentityTestBase() {
    @Autowired lateinit var contacts: ContactPointRepository

    @Autowired lateinit var decider: PolicyDecider

    private fun records(
        owner: UUID,
        permission: String,
    ): List<JsonNode> =
        jdbc
            .sql(
                "select payload::text from outbox_event where subject = 'audit.decision.v1' " +
                    "and payload->>'owner' = ? and payload->>'permission' = ? order by created_at",
            ).params(owner.toString(), permission)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    private fun notificationToken(): String {
        val client = props.clients.notificationService
        val answer =
            mvc
                .post("/oauth2/token") {
                    with(httpBasic(client.id, client.secret!!))
                    param("grant_type", "client_credentials")
                    param("scope", "contact-points:read")
                }.andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        return json.readTree(answer)["access_token"].asText()
    }

    private fun staff(
        id: UUID,
        role: Role,
    ) = jwt().jwt {
        it
            .subject(id.toString())
            .claim("roles", listOf(role.name, "TAX_USER"))
            .claim("amr", listOf("pwd", "otp", "mfa"))
            .claim("azp", "taxfiller-admin")
    }

    @Test
    fun `notification-service reading an address is one record of the service on that account`() {
        val (id, _) = createUser()
        mvc
            .get("/v1/internal/accounts/$id/contact-points") { header("Authorization", "Bearer ${notificationToken()}") }
            .andExpect { status { isOk() } }
        val record = records(id, "account.contact.read").shouldHaveSize(1).single()
        record["service"].asText() shouldBe "identity-service"
        record["subject"].asText() shouldBe "taxfiller-notification-service"
        record["actor"].isNull shouldBe true
        record["relationship"].asText() shouldBe "service"
        record["bundle"].asText() shouldBe "notification-service"
        record["resourceType"].asText() shouldBe "account"
        record["resourceId"].asText() shouldBe id.toString()
        record["result"].asText() shouldBe "allow"
    }

    @Test
    fun `a contact read whose record cannot be written is refused, not answered`() {
        val audit = DecisionAudit(DecisionRecorder.UNAVAILABLE, "identity-service")
        val unrecorded = ContactPointService(contacts, decider, audit, clock) { null }
        val client = props.clients.notificationService.id
        val caller = TokenClaims.principal(mapOf("sub" to client, "azp" to client, "scope" to "contact-points:read"))
        shouldThrow<AuditUnavailableException> { unrecorded.of(caller, UUID.randomUUID()) }
    }

    @Test
    fun `a staff member on one account is one record per action, owned by that account`() {
        val (target, _) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        mvc.get("/v1/admin/users/$target/sessions") { with(staff(support, Role.SUPPORT)) }.andExpect { status { isOk() } }
        mvc
            .post("/v1/admin/users/$target/lock") {
                with(staff(support, Role.SUPPORT))
                with(csrf())
            }.andExpect { status { isNoContent() } }
        val actions = records(target, "admin.users.read").shouldHaveSize(2)
        actions.forEach {
            it["subject"].asText() shouldBe support.toString()
            it["relationship"].asText() shouldBe "staff"
            it["bundle"].asText() shouldBe "SUPPORT"
            it["resourceType"].asText() shouldBe "account"
            it["resourceId"].asText() shouldBe target.toString()
        }
    }

    @Test
    fun `a staff route still refuses a person and answers an unknown account as before`() {
        val (target, email) = createUser()
        val (support, _) = createUser(Role.SUPPORT)
        val own = bffTokens(email)["access_token"].asText()
        mvc.get("/v1/admin/users/$target/sessions") { header("Authorization", "Bearer $own") }.andExpect { status { isForbidden() } }
        mvc.get("/v1/admin/users/not-an-id/sessions") { with(staff(support, Role.SUPPORT)) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("user_not_found") }
        }
        records(target, "admin.users.read").map { it["result"].asText() } shouldBe listOf("deny")
    }
}
