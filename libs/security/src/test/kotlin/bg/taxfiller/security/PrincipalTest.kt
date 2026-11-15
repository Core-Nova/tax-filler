package bg.taxfiller.security

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/**
 * The decision table for "may this caller touch this taxpayer's data".
 * Every row is a case the authorization design names explicitly.
 */
class PrincipalTest {
    private fun owner(id: String) = Principal(id, null, setOf(Role.TAX_USER), emptySet(), emptySet(), "s", null)

    private fun delegate(
        client: String,
        scopes: Set<String>,
        years: Set<Int>,
    ) = Principal(client, "accountant-1", setOf(Role.TAX_USER), scopes, years, null, "dlg-1")

    @Test
    fun `the owner may do anything with their own data`() {
        val p = owner("u1")
        p.mayAct("u1", Scopes.CASE_WRITE, 2026) shouldBe true
        p.mayAct("u1", Scopes.FILING_PREPARE, 2025) shouldBe true
        p.isOwnerInPerson("u1") shouldBe true
    }

    @Test
    fun `nobody may touch another person's data`() {
        val p = owner("u1")
        p.mayAct("u2", Scopes.CASE_READ, 2026) shouldBe false
        p.isOwnerInPerson("u2") shouldBe false
        Principal("u1", null, setOf(Role.ACCOUNTANT, Role.ADMIN), emptySet(), emptySet(), null, null)
            .mayAct("u2", Scopes.CASE_READ, 2026) shouldBe false
    }

    @Test
    fun `a delegate may act only inside granted scopes`() {
        val p = delegate("client", setOf(Scopes.CASE_READ), setOf(2026))
        p.mayAct("client", Scopes.CASE_READ, 2026) shouldBe true
        p.mayAct("client", Scopes.CASE_WRITE, 2026) shouldBe false
        p.mayAct("client", Scopes.DOCUMENTS_READ, 2026) shouldBe false
    }

    @Test
    fun `a delegate may act only for granted tax years`() {
        val p = delegate("client", setOf(Scopes.CASE_READ, Scopes.CASE_WRITE), setOf(2026))
        p.mayAct("client", Scopes.CASE_WRITE, 2026) shouldBe true
        p.mayAct("client", Scopes.CASE_WRITE, 2025) shouldBe false
    }

    @Test
    fun `a delegate is never the owner in person`() {
        val p = delegate("client", Scopes.ALL_DELEGABLE, setOf(2026))
        p.isOwnerInPerson("client") shouldBe false
        p.auditActor shouldBe "accountant-1"
    }

    @Test
    fun `a delegate for one client cannot reach another client`() {
        val p = delegate("client-a", Scopes.ALL_DELEGABLE, setOf(2026))
        p.mayAct("client-b", Scopes.CASE_READ, 2026) shouldBe false
    }

    @Test
    fun `full decision table`() {
        val scopes = listOf(Scopes.CASE_READ, Scopes.CASE_WRITE, Scopes.DOCUMENTS_READ)
        for (granted in listOf(emptySet(), setOf(Scopes.CASE_READ), scopes.toSet())) {
            for (years in listOf(emptySet(), setOf(2026), setOf(2025, 2026))) {
                val p = delegate("c", granted, years)
                for (scope in scopes) {
                    for (year in listOf(2025, 2026)) {
                        p.mayAct("c", scope, year) shouldBe (scope in granted && year in years)
                        p.mayAct("other", scope, year) shouldBe false
                    }
                }
            }
        }
    }
}
