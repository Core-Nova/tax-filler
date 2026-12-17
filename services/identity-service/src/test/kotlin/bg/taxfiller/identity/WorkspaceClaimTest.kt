package bg.taxfiller.identity

import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.get
import java.util.Base64
import java.util.UUID

/** AC03 with `identity.own_workspace_claim` on: an accountant without an active firm carries their own workspace as `ws`. */
class WorkspaceClaimTest : FirmTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun ownWorkspaceClaim(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.identity.flags.enabled") { "identity.own_workspace_claim" }
        }
    }

    private fun claimsOf(tokens: JsonNode): JsonNode =
        json.readTree(Base64.getUrlDecoder().decode(tokens["access_token"].asText().split('.')[1]))

    private fun ownWorkspace(id: UUID): String =
        jdbc
            .sql("select workspace_id from workspace_member where user_id = ? and role = 'owner'")
            .param(id)
            .query(UUID::class.java)
            .single()
            .toString()

    @Test
    fun `an accountant's token names their own workspace, without firm roles, and the list marks it active`() {
        val (id, email) = createUser(Role.ACCOUNTANT)
        val claims = claimsOf(bffTokens(email))
        claims["ws"].asText() shouldBe ownWorkspace(id)
        claims.has("ws_roles") shouldBe false
        mvc.get("/v1/workspaces") { with(self(id)) }.andExpect { jsonPath("$.items[0].active") { value(true) } }
    }

    @Test
    fun `a personal account, and one gone back to personal, carry no ws`() {
        val (_, email) = createUser()
        claimsOf(bffTokens(email)).has("ws") shouldBe false
        val (former, formerEmail) = createUser(Role.ACCOUNTANT)
        jdbc.sql("update app_user set tier = 'personal' where id = ?").param(former).update()
        claimsOf(bffTokens(formerEmail)).has("ws") shouldBe false
    }

    @Test
    fun `an active firm wins over the own workspace, as before`() {
        val partner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(partner)
        val claims = claimsOf(signIn(partner))
        claims["ws"].asText() shouldBe firm
        claims["ws_roles"][0].asText() shouldBe "partner"
    }
}
