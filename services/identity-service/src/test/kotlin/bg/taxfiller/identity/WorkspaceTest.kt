package bg.taxfiller.identity

import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.util.Base64
import java.util.UUID

/** AC03: workspaces. An accountant's own workspace follows the tier; a firm is a workspace with the firm's id. Flag off. */
class WorkspaceTest : FirmTestBase() {
    private fun list(id: UUID): ResultActionsDsl = mvc.get("/v1/workspaces") { with(self(id)) }

    private fun one(
        id: UUID,
        workspace: String,
    ): ResultActionsDsl = mvc.get("/v1/workspaces/$workspace") { with(self(id)) }

    private fun admin(id: UUID): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("ADMIN", "TAX_USER"))
                .claim("amr", listOf("pwd", "otp", "mfa"))
                .claim("azp", "taxfiller-admin")
        }

    private fun ownWorkspaces(id: UUID): List<UUID> =
        jdbc
            .sql("select workspace_id from workspace_member where user_id = ? and role = 'owner'")
            .param(id)
            .query(UUID::class.java)
            .list()

    private fun claimsOf(tokens: JsonNode): JsonNode =
        json.readTree(Base64.getUrlDecoder().decode(tokens["access_token"].asText().split('.')[1]))

    @Test
    fun `a personal account has no workspace, and asking for one is 404`() {
        val (id, email) = createUser()
        list(id).andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(0) }
        }
        one(id, UUID.randomUUID().toString()).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("workspace_not_found") }
        }
        one(id, "not-a-uuid").andExpect { jsonPath("$.code") { value("workspace_not_found") } }
        claimsOf(bffTokens(email)).has("ws") shouldBe false
    }

    @Test
    fun `the approval gives the accountant their own workspace, once, and the token still has no ws with the flag off`() {
        val (adminId, _) = createUser(Role.ADMIN)
        val (id, email) = createUser()
        mvc.post("/v1/users/me/tier/upgrade") {
            with(self(id))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("displayName" to "Sample Accountant", "acceptances" to accepting("accountant-terms")))
        }
        ownWorkspaces(id) shouldBe emptyList()
        mvc
            .post("/v1/admin/accountants/$id/approve") {
                with(admin(adminId))
                with(csrf())
                contentType = MediaType.APPLICATION_JSON
                content = "{}"
            }.andExpect { status { isOk() } }
        val own = ownWorkspaces(id).single()
        list(id).andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(1) }
            jsonPath("$.items[0].id") { value(own.toString()) }
            jsonPath("$.items[0].kind") { value("solo") }
            jsonPath("$.items[0].name") { value("Sample Accountant") }
            jsonPath("$.items[0].roles[0]") { value("owner") }
            jsonPath("$.items[0].active") { value(false) }
        }
        one(id, own.toString()).andExpect {
            status { isOk() }
            jsonPath("$.kind") { value("solo") }
        }
        claimsOf(bffTokens(email)).has("ws") shouldBe false
    }

    @Test
    fun `a firm is a workspace with the firm's id, listed after the own one, and only members see either`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        jdbc
            .sql("select kind from workspace where id = ? and firm_id = id")
            .param(UUID.fromString(firm))
            .query(String::class.java)
            .single() shouldBe "firm"
        val own = ownWorkspaces(partner.id).single().toString()
        list(partner.id).andExpect {
            jsonPath("$.items.length()") { value(2) }
            jsonPath("$.items[0].id") { value(own) }
            jsonPath("$.items[1].id") { value(firm) }
            jsonPath("$.items[1].kind") { value("firm") }
            jsonPath("$.items[1].name") { value("Sample Accounting Ltd") }
            jsonPath("$.items[1].roles[0]") { value("partner") }
            jsonPath("$.items[1].active") { value(true) }
        }
        one(partner.id, firm).andExpect { jsonPath("$.active") { value(true) } }
        val (stranger, _) = createUser(Role.ACCOUNTANT)
        one(stranger, firm).andExpect { status { isNotFound() } }
        one(stranger, own).andExpect { jsonPath("$.code") { value("workspace_not_found") } }
    }

    @Test
    fun `a delegated token may not list workspaces`() {
        val (id, _) = createUser(Role.ACCOUNTANT)
        mvc
            .get("/v1/workspaces") {
                with(
                    jwt().jwt {
                        it
                            .subject(UUID.randomUUID().toString())
                            .claim("act", mapOf("sub" to id.toString()))
                            .claim("roles", emptyList<String>())
                            .claim("delegation_id", UUID.randomUUID().toString())
                            .claim("azp", "taxfiller-bff")
                    },
                )
            }.andExpect { status { isForbidden() } }
    }

    @Test
    fun `going back to personal keeps the own workspace, and deleting the account removes it`() {
        val (id, _) = createUser(Role.ACCOUNTANT)
        val own = ownWorkspaces(id).single()
        mvc.post("/v1/users/me/tier/downgrade") { with(self(id)) }.andExpect { status { isOk() } }
        list(id).andExpect { jsonPath("$.items[0].id") { value(own.toString()) } }
        mvc
            .delete("/v1/users/me") {
                with(jwt().jwt { it.subject(id.toString()).claim("roles", listOf("TAX_USER")) })
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect { status { is2xxSuccessful() } }
        jdbc
            .sql("select count(*) from workspace where id = ?")
            .param(own)
            .query(Long::class.java)
            .single() shouldBe 0L
    }
}
