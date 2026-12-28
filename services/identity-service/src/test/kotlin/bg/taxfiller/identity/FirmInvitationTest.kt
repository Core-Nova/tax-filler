package bg.taxfiller.identity

import bg.taxfiller.security.Role
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.time.LocalDate

/** AX04: invitations to join a firm, absences, the second factor at sign-in for members, and what the events carry. */
class FirmInvitationTest : FirmTestBase() {
    private fun absence(
        caller: RequestPostProcessor,
        membership: String,
        cover: String? = null,
    ) = mvc.post("/v1/absences") {
        with(caller)
        contentType = MediaType.APPLICATION_JSON
        content =
            json.writeValueAsString(
                mapOf("membershipId" to membership, "startsOn" to "2026-12-21", "endsOn" to "2026-12-31", "coverMembershipId" to cover),
            )
    }

    @Test
    fun `the partner invites, only the invited address accepts, once, and a cancelled invitation is gone`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (invited, invitedEmail) = createUser()
        val (other, _) = createUser()
        val sent = body(invite(owner.id, firm, invitedEmail, "assistant").andExpect { status { isCreated() } })
        sent["status"]["key"].asText() shouldBe "open"
        sent["actions"].map { it["key"].asText() } shouldContainExactly listOf("cancel")
        val mail = firmInvitesSent.sent.last { it.email == invitedEmail }
        mail.inviterUserId shouldBe owner.id
        mail.link shouldStartWith "${props.publicBaseUrl}/firm/invitations/accept?code="
        val row =
            jdbc
                .sql("select * from firm_invitation where id = ?::uuid")
                .param(sent["id"].asText())
                .query()
                .listOfRows()
                .single()
        row.values.joinToString() shouldNotContain invitedEmail
        row.values.joinToString() shouldNotContain firmInvitesSent.codeFor(invitedEmail)

        val code = firmInvitesSent.codeFor(invitedEmail)
        acceptInvite(other, code).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("invitation_not_found") }
        }
        val joined = body(acceptInvite(invited, code).andExpect { status { isCreated() } })
        joined["data"]["roles"].map { it.asText() } shouldContainExactly listOf("assistant")
        joined["data"]["userId"].asText() shouldBe invited.toString()
        acceptInvite(invited, code).andExpect { status { isNotFound() } }

        val (late, lateEmail) = createUser()
        val second = body(invite(owner.id, firm, lateEmail, "reception"))
        mvc
            .delete(
                "/v1/invites/${second["id"].asText()}",
            ) { with(member(owner.id, firm, "partner")) }
            .andExpect { status { isNoContent() } }
        acceptInvite(late, firmInvitesSent.codeFor(lateEmail)).andExpect { status { isNotFound() } }
        val listed = body(mvc.get("/v1/invites") { with(member(owner.id, firm, "partner")) }.andExpect { status { isOk() } })["items"]
        listed.map { it["status"]["key"].asText() }.toSet() shouldBe setOf("accepted", "cancelled")

        val other2 = accountWithSecondFactor(Role.ACCOUNTANT)
        val otherFirm = createFirm(other2)
        mvc.delete("/v1/invites/${second["id"].asText()}") { with(member(other2.id, otherFirm, "partner")) }.andExpect {
            jsonPath("$.code") { value("invitation_not_found") }
        }
        invite(owner.id, firm, newEmail(), "owner").andExpect { jsonPath("$.code") { value("role_unknown") } }
    }

    @Test
    fun `a member sets their own absence, the partner anyone's, and nobody else`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (staff, staffEmail) = createUser()
        join(owner, firm, staff, staffEmail, "accountant")
        val partnerMembership = membershipId(firm, owner.id)
        val staffMembership = membershipId(firm, staff)
        val accountant = member(staff, firm, "accountant")
        val own = body(absence(accountant, staffMembership, cover = partnerMembership).andExpect { status { isCreated() } })
        absence(accountant, partnerMembership).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("permission_missing") }
        }
        val byPartner = body(absence(member(owner.id, firm, "partner"), partnerMembership).andExpect { status { isCreated() } })
        absence(accountant, staffMembership, cover = staffMembership).andExpect { jsonPath("$.code") { value("cover_invalid") } }

        val seen = body(mvc.get("/v1/absences") { with(accountant) }.andExpect { status { isOk() } })["items"]
        seen.single { it["id"] == own["id"] }["actions"].map { it["key"].asText() } shouldContainExactly listOf("delete")
        seen.single { it["id"] == byPartner["id"] }["actions"].size() shouldBe 0
        mvc.delete("/v1/absences/${byPartner["id"].asText()}") { with(accountant) }.andExpect {
            jsonPath("$.code") { value("permission_missing") }
        }
        outbox("identity.member.absence_removed.v1", firm).size shouldBe 0
        val ownId = own["id"].asText()
        val other = accountWithSecondFactor(Role.ACCOUNTANT)
        val otherPartner = member(other.id, createFirm(other), "partner")
        mvc.delete("/v1/absences/$ownId") { with(otherPartner) }.andExpect { status { isNotFound() } }
        mvc.delete("/v1/absences/$ownId") { with(accountant) }.andExpect { status { isNoContent() } }
        mvc.delete("/v1/absences/$ownId") { with(accountant) }.andExpect { status { isNotFound() } }
        val removed = outbox("identity.member.absence_removed.v1", firm).single()
        removed["absenceId"].asText() shouldBe ownId
        removed["memberId"].asText() shouldBe staffMembership
        removed["actorId"].asText() shouldBe staff.toString()
        val event = outbox("identity.member.absence_set.v1", firm).single { it["absenceId"].asText() == ownId }
        event["memberId"].asText() shouldBe staffMembership
        LocalDate.parse(event["fromDate"].asText()) shouldBe LocalDate.parse("2026-12-21")
        event["coverMemberId"].asText() shouldBe partnerMembership
        event["userId"].asText() shouldBe staff.toString()
        event["coverUserId"].asText() shouldBe owner.id.toString()
    }

    @Test
    fun `an active firm member must pass the second factor at sign-in, enrolling first when they have none`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (plain, plainEmail) = createUser()
        passwordStep(plainEmail)!! shouldContain "/oauth2/authorize"
        join(owner, firm, plain, plainEmail, "read-only")
        passwordStep(plainEmail) shouldBe "/login/otp/enrol"
        passwordStep(owner.email) shouldBe "/login/otp"
    }

    @Test
    fun `firm events carry ids, role keys and dates, never an address or a name`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner, "Distinctive Sample Name Ltd")
        val (staff, staffEmail) = createUser()
        join(owner, firm, staff, staffEmail, "assistant")
        absence(member(staff, firm, "assistant"), membershipId(firm, staff)).andExpect { status { isCreated() } }
        mvc
            .post("/v1/members/${membershipId(firm, staff)}/transitions") {
                with(member(owner.id, firm, "partner"))
                contentType = MediaType.APPLICATION_JSON
                content = """{"to":"inactive"}"""
            }.andExpect { status { isOk() } }
        val subjects =
            listOf(
                "identity.firm.created.v1",
                "identity.member.joined.v1",
                "identity.member.deactivated.v1",
                "identity.member.absence_set.v1",
            )
        subjects.forEach { subject ->
            val events = outbox(subject, firm)
            events.isNotEmpty() shouldBe true
            events.forEach {
                it.toString() shouldNotContain "@"
                it.toString() shouldNotContain "Distinctive"
            }
        }
    }
}
