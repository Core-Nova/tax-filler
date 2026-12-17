package bg.taxfiller.identity

import bg.taxfiller.identity.model.TaxpayerKind
import bg.taxfiller.identity.repository.JdbcTaxpayerRepository
import bg.taxfiller.identity.repository.WorkspaceRepository
import bg.taxfiller.security.Role
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.get
import java.util.UUID

/**
 * AC01: the taxpayer, separate from the login. Every account has its own (`self`) taxpayer whose id is the account id,
 * from sign-up or on first use; a managed taxpayer is in the custody of its workspace (the custodian exchange's source)
 * until it is archived or claimed.
 */
class TaxpayerTest : FirmTestBase() {
    @Autowired lateinit var taxpayers: JdbcTaxpayerRepository

    @Autowired lateinit var workspaces: WorkspaceRepository

    private fun selfRows(id: UUID): Long =
        jdbc
            .sql("select count(*) from taxpayer where kind = 'self' and owner_user_id = ?")
            .param(id)
            .query(Long::class.java)
            .single()

    private fun managed(
        workspace: UUID,
        archived: Boolean = false,
        claimedBy: UUID? = null,
    ): UUID {
        val id = UUID.randomUUID()
        jdbc
            .sql(
                "insert into taxpayer (id, kind, workspace_id, claimed_by_user_id, archived_at) " +
                    "values (?, 'managed', ?, ?, case when ? then now() end)",
            ).params(id, workspace, claimedBy, archived)
            .update()
        return id
    }

    @Test
    fun `sign-up gives the account its own taxpayer, whose id is the account id`() {
        val (id, _) = createUser()
        selfRows(id) shouldBe 1L
        mvc.get("/v1/taxpayers/me") { with(self(id)) }.andExpect {
            status { isOk() }
            jsonPath("$.id") { value(id.toString()) }
            jsonPath("$.kind") { value("self") }
            jsonPath("$.ownerUserId") { value(id.toString()) }
            jsonPath("$.workspaceId") { doesNotExist() }
            jsonPath("$.claimedBy") { doesNotExist() }
        }
    }

    @Test
    fun `a missing own taxpayer is created on first use, once`() {
        val (id, _) = createUser()
        jdbc.sql("delete from taxpayer where id = ?").param(id).update()
        mvc.get("/v1/taxpayers/me") { with(self(id)) }.andExpect {
            status { isOk() }
            jsonPath("$.id") { value(id.toString()) }
        }
        mvc.get("/v1/taxpayers/me") { with(self(id)) }.andExpect { status { isOk() } }
        selfRows(id) shouldBe 1L
    }

    @Test
    fun `an exchanged token is refused, an unknown account is 404`() {
        val (id, _) = createUser()
        val delegated =
            jwt().jwt {
                it
                    .subject(id.toString())
                    .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                    .claim("delegation_id", UUID.randomUUID().toString())
                    .claim("scope", listOf("case:read"))
                    .claim("tax_years", listOf(2026))
                    .claim("azp", "taxfiller-bff")
            }
        mvc.get("/v1/taxpayers/me") { with(delegated) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        mvc.get("/v1/taxpayers/me") { with(self(UUID.randomUUID())) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("taxpayer_not_found") }
        }
    }

    @Test
    fun `a managed taxpayer is in the custody of its workspace until archived or claimed`() {
        val (accountant, _) = createUser(Role.ACCOUNTANT)
        val (client, _) = createUser()
        val ws = workspaces.ownOf(accountant)!!
        val held = managed(ws)
        taxpayers.workspaceOf(held) shouldBe ws
        taxpayers.find(held)!!.kind shouldBe TaxpayerKind.MANAGED
        taxpayers.workspaceOf(managed(ws, archived = true)) shouldBe null
        taxpayers.workspaceOf(managed(ws, claimedBy = client)) shouldBe null
        taxpayers.workspaceOf(client) shouldBe null
        taxpayers.workspaceOf(UUID.randomUUID()) shouldBe null
    }

    @Test
    fun `a self taxpayer must be its account and a managed one needs a workspace`() {
        val (id, _) = createUser()
        val other = UUID.randomUUID()
        runCatching {
            jdbc.sql("insert into taxpayer (id, kind, owner_user_id) values (?, 'self', ?)").params(other, id).update()
        }.isFailure shouldBe true
        runCatching {
            jdbc.sql("insert into taxpayer (id, kind) values (?, 'managed')").param(other).update()
        }.isFailure shouldBe true
    }
}
