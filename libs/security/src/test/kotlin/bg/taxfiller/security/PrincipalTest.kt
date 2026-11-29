package bg.taxfiller.security

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Who is audited. Who may do what is the decision function's job (authz/SubjectsTest, PolicyVectorsTest). */
class PrincipalTest {
    @Test
    fun `the owner is audited as themselves, a delegate as the actor`() {
        val owner = Principal("u1", null, setOf(Role.TAX_USER), emptySet(), emptySet(), "s", null)
        owner.auditActor shouldBe "u1"
        owner.isDelegated shouldBe false
        val delegate = Principal("client", "accountant-1", setOf(Role.TAX_USER), Scopes.ALL_DELEGABLE, setOf(2026), null, "dlg-1")
        delegate.auditActor shouldBe "accountant-1"
        delegate.isDelegated shouldBe true
        delegate.hasRole(Role.TAX_USER) shouldBe true
    }
}
