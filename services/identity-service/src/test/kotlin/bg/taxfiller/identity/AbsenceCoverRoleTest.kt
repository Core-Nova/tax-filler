package bg.taxfiller.identity

import bg.taxfiller.security.Role
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor

/** AF05: a member who can only read cannot be named as the cover; one who can work can. */
class AbsenceCoverRoleTest : FirmTestBase() {
    private fun absenceWithCover(
        caller: RequestPostProcessor,
        away: String,
        cover: String,
    ): ResultActionsDsl =
        mvc.post("/v1/absences") {
            with(caller)
            contentType = MediaType.APPLICATION_JSON
            content =
                json.writeValueAsString(
                    mapOf("membershipId" to away, "startsOn" to "2026-12-21", "endsOn" to "2026-12-31", "coverMembershipId" to cover),
                )
        }

    @Test
    fun `a read-only member cannot cover an absence, an assistant can`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (viewer, viewerEmail) = createUser()
        join(owner, firm, viewer, viewerEmail, "read-only")
        val (assistant, assistantEmail) = createUser()
        join(owner, firm, assistant, assistantEmail, "assistant")
        val away = membershipId(firm, owner.id)
        val partner = member(owner.id, firm, "partner")

        absenceWithCover(partner, away, membershipId(firm, viewer)).andExpect {
            status { isBadRequest() }
            jsonPath("$.code") { value("cover_read_only") }
        }
        absenceWithCover(partner, away, membershipId(firm, assistant)).andExpect { status { isCreated() } }
    }
}
