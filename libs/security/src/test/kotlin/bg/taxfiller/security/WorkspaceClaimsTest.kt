package bg.taxfiller.security

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

class WorkspaceClaimsTest {
    private val workspace = UUID.fromString("6b0f7a52-3c1d-4e8a-9f20-1d2c3b4a5e6f")

    private fun principal(
        ws: String?,
        subject: String = "person-1",
        actor: String? = null,
    ) = Principal(subject, actor, emptySet(), emptySet(), emptySet(), null, null, ws = ws)

    @Test
    fun `the claim is read as a workspace id, and anything else is no claim`() {
        WorkspaceClaims.claimed(principal(workspace.toString())) shouldBe workspace
        WorkspaceClaims.claimed(principal(null)) shouldBe null
        WorkspaceClaims.claimed(principal("not-a-uuid")) shouldBe null
    }

    @Test
    fun `a claimed workspace counts only when membership confirms the person`() {
        val members = WorkspaceMembership { id, person -> id == workspace && person == "person-1" }
        WorkspaceClaims.verified(principal(workspace.toString()), members) shouldBe workspace
        WorkspaceClaims.verified(principal(workspace.toString(), subject = "person-2"), members) shouldBe null
        WorkspaceClaims.verified(principal(UUID.randomUUID().toString()), members) shouldBe null
        WorkspaceClaims.verified(principal(null), members) shouldBe null
    }

    @Test
    fun `on an exchanged token the acting person is checked, not the client`() {
        val members = WorkspaceMembership { _, person -> person == "accountant-1" }
        val exchanged = principal(workspace.toString(), subject = "client-1", actor = "accountant-1")
        WorkspaceClaims.verified(exchanged, members) shouldBe workspace
        WorkspaceClaims.verified(principal(workspace.toString(), subject = "client-1"), members) shouldBe null
    }
}
