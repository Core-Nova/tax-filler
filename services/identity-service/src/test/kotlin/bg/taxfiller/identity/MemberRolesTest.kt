package bg.taxfiller.identity

import bg.taxfiller.security.Role
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.patch
import org.springframework.test.web.servlet.request.RequestPostProcessor

/** The roles screen (2026-12-22): the partner changes a member's firm roles through `PATCH /v1/members/{id}`. */
class MemberRolesTest : FirmTestBase() {
    private fun changeRoles(
        caller: RequestPostProcessor,
        member: String,
        roles: Any,
    ): ResultActionsDsl =
        mvc.patch("/v1/members/$member") {
            with(caller)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("roles" to roles))
        }

    @Test
    fun `a role change needs at least one role and only known ones`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (colleague, colleagueEmail) = createUser()
        join(owner, firm, colleague, colleagueEmail, "assistant")
        val memberId = membershipId(firm, colleague)
        val partner = member(owner.id, firm, "partner")
        changeRoles(partner, memberId, emptyList<String>()).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("validation_failed") }
        }
        changeRoles(partner, memberId, listOf("assistant", "owner")).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("role_unknown") }
        }
        outbox("identity.member.changed.v1", firm).isEmpty() shouldBe true
    }

    @Test
    fun `only a partner changes roles, an accountant is refused on the token's own firm roles`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (colleague, colleagueEmail) = createUser(Role.ACCOUNTANT)
        join(owner, firm, colleague, colleagueEmail, "accountant")
        changeRoles(member(colleague, firm, "accountant"), membershipId(firm, colleague), listOf("partner")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("partner_only") }
        }
        outbox("identity.member.changed.v1", firm).isEmpty() shouldBe true
    }

    @Test
    fun `a partner makes a colleague partner and may then give up the role, the change is announced with the actor`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (colleague, colleagueEmail) = createUser(Role.ACCOUNTANT)
        join(owner, firm, colleague, colleagueEmail, "accountant")
        val partner = member(owner.id, firm, "partner")
        val colleagueId = membershipId(firm, colleague)
        val promoted = body(changeRoles(partner, colleagueId, listOf("partner", "accountant")).andExpect { status { isOk() } })
        promoted["data"]["roles"].map { it.asText() } shouldContainExactlyInAnyOrder listOf("accountant", "partner")
        val own = membershipId(firm, owner.id)
        val stepped = body(changeRoles(partner, own, listOf("accountant")).andExpect { status { isOk() } })
        stepped["data"]["roles"].map { it.asText() } shouldContainExactly listOf("accountant")
        // the colleague is now the only partner and keeps the role
        changeRoles(member(colleague, firm, "partner"), colleagueId, listOf("accountant")).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("last_partner") }
        }
        val events = outbox("identity.member.changed.v1", firm)
        events.map { it["actorId"].asText() } shouldContainExactly listOf(owner.id.toString(), owner.id.toString())
        events.forEach { it.toString().contains(colleagueEmail) shouldBe false }
    }
}
