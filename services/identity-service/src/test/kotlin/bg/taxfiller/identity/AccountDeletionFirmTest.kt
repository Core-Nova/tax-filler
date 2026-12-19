package bg.taxfiller.identity

import bg.taxfiller.identity.model.EmailHashes
import bg.taxfiller.identity.service.MembershipErasureService
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.patch
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.util.UUID

/** AX04 with M14: deleting an account ends the person's firm memberships, absences, covers and invitations. */
class AccountDeletionFirmTest : FirmTestBase() {
    @Autowired lateinit var firmExit: MembershipErasureService

    private fun deleteMe(id: UUID): ResultActionsDsl =
        mvc.delete("/v1/users/me") {
            with(self(id))
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("password" to PASSWORD))
        }

    private fun absence(
        caller: RequestPostProcessor,
        membership: String,
        cover: String? = null,
    ): JsonNode =
        body(
            mvc
                .post("/v1/absences") {
                    with(caller)
                    contentType = MediaType.APPLICATION_JSON
                    content =
                        json.writeValueAsString(
                            mapOf(
                                "membershipId" to membership,
                                "startsOn" to "2027-01-11",
                                "endsOn" to "2027-01-15",
                                "coverMembershipId" to cover,
                            ),
                        )
                }.andExpect { status { isCreated() } },
        )

    private fun statusOf(membership: String): String =
        jdbc
            .sql("select status from membership where id = ?::uuid")
            .param(membership)
            .query(String::class.java)
            .single()

    private fun accountStatus(id: UUID): String =
        jdbc
            .sql("select status from app_user where id = ?")
            .param(id)
            .query(String::class.java)
            .single()

    private fun absencesOf(firm: String): List<Map<String, Any?>> =
        jdbc
            .sql("select id, membership_id, cover_membership_id, starts_on, ends_on from absence where firm_id = ?::uuid")
            .param(firm)
            .query()
            .listOfRows()

    private fun JsonNode.absentOrNull(field: String): Boolean = path(field).let { it.isMissingNode || it.isNull }

    @Test
    fun `deleting the account of a member ends the membership like a deactivation`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (colleague, colleagueEmail) = createUser()
        join(owner, firm, colleague, colleagueEmail, "accountant")
        val membership = membershipId(firm, colleague)

        deleteMe(colleague).andExpect { status { isAccepted() } }

        statusOf(membership) shouldBe "inactive"
        val event = outbox("identity.member.deactivated.v1", firm).single()
        event["memberId"].asText() shouldBe membership
        event["userId"].asText() shouldBe colleague.toString()
        event["actorId"].asText() shouldBe colleague.toString()
        event.absentOrNull("handoverTo") shouldBe true
        event.toString() shouldNotContain "@"
        // a still valid access token of the deleted member is refused by the firm check at once
        mvc.get("/v1/members") { with(member(colleague, firm, "accountant")) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("member_inactive") }
        }
        statusOf(membershipId(firm, owner.id)) shouldBe "active"
    }

    @Test
    fun `memberships of several firms all end, and the active firm is cleared`() {
        val first = accountWithSecondFactor(Role.ACCOUNTANT)
        val firstFirm = createFirm(first, "Sample Books Ltd")
        val second = accountWithSecondFactor(Role.ACCOUNTANT)
        val secondFirm = createFirm(second, "Example Ledger OOD")
        val (person, personEmail) = createUser()
        join(first, firstFirm, person, personEmail, "accountant")
        join(second, secondFirm, person, personEmail, "assistant")

        deleteMe(person).andExpect { status { isAccepted() } }

        listOf(firstFirm, secondFirm).forEach { firm ->
            statusOf(membershipId(firm, person)) shouldBe "inactive"
            outbox("identity.member.deactivated.v1", firm).single()["userId"].asText() shouldBe person.toString()
        }
        jdbc
            .sql("select active_firm_id is null from app_user where id = ?")
            .param(person)
            .query(Boolean::class.java)
            .single() shouldBe true
    }

    @Test
    fun `an open invitation to the deleted address is cancelled, another stays open`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (invited, invitedEmail) = createUser()
        val (bystander, bystanderEmail) = createUser()
        val mine = body(invite(owner.id, firm, invitedEmail, "assistant").andExpect { status { isCreated() } })
        val theirs = body(invite(owner.id, firm, bystanderEmail, "assistant").andExpect { status { isCreated() } })

        deleteMe(invited).andExpect { status { isAccepted() } }

        val listed = body(mvc.get("/v1/invites") { with(member(owner.id, firm, "partner")) })["items"]
        listed.single { it["id"] == mine["id"] }["status"]["key"].asText() shouldBe "cancelled"
        listed.single { it["id"] == theirs["id"] }["status"]["key"].asText() shouldBe "open"
        acceptInvite(bystander, firmInvitesSent.codeFor(bystanderEmail)).andExpect { status { isCreated() } }
    }

    @Test
    fun `the deleted member's own absence goes, and one they cover is set again without them`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (colleague, colleagueEmail) = createUser()
        join(owner, firm, colleague, colleagueEmail, "accountant")
        val partnerMembership = membershipId(firm, owner.id)
        val colleagueMembership = membershipId(firm, colleague)
        val partner = member(owner.id, firm, "partner")
        val covered = absence(partner, partnerMembership, cover = colleagueMembership)
        val own = absence(member(colleague, firm, "accountant"), colleagueMembership)

        deleteMe(colleague).andExpect { status { isAccepted() } }

        val removed = outbox("identity.member.absence_removed.v1", firm)
        removed.map { it["absenceId"].asText() } shouldContainExactlyInAnyOrder listOf(covered["id"].asText(), own["id"].asText())
        removed.forEach { it["actorId"].asText() shouldBe colleague.toString() }
        val left = absencesOf(firm).single()
        left["membership_id"].toString() shouldBe partnerMembership
        left["cover_membership_id"] shouldBe null
        left["starts_on"].toString() shouldBe "2027-01-11"
        left["ends_on"].toString() shouldBe "2027-01-15"
        left["id"].toString() shouldNotBe covered["id"].asText()
        val again = outbox("identity.member.absence_set.v1", firm).last()
        again["absenceId"].asText() shouldBe left["id"].toString()
        again["userId"].asText() shouldBe owner.id.toString()
        again.absentOrNull("coverMemberId") shouldBe true
        again.absentOrNull("coverUserId") shouldBe true
    }

    @Test
    fun `the last partner of a firm with other members is refused until another member is partner`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (colleague, colleagueEmail) = createUser()
        join(owner, firm, colleague, colleagueEmail, "accountant")
        val own = membershipId(firm, owner.id)

        deleteMe(owner.id).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("last_partner") }
        }
        accountStatus(owner.id) shouldBe "active"
        statusOf(own) shouldBe "active"
        outbox("identity.member.deactivated.v1", firm) shouldHaveSize 0

        mvc
            .patch("/v1/members/${membershipId(firm, colleague)}") {
                with(member(owner.id, firm, "partner"))
                contentType = MediaType.APPLICATION_JSON
                content = """{"roles":["partner"]}"""
            }.andExpect { status { isOk() } }
        deleteMe(owner.id).andExpect { status { isAccepted() } }
        statusOf(own) shouldBe "inactive"
        statusOf(membershipId(firm, colleague)) shouldBe "active"
    }

    @Test
    fun `the sole member of a firm may delete the account, and the firm is left without members`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)

        deleteMe(owner.id).andExpect { status { isAccepted() } }

        statusOf(membershipId(firm, owner.id)) shouldBe "inactive"
        outbox("identity.member.deactivated.v1", firm).single()["userId"].asText() shouldBe owner.id.toString()
    }

    @Test
    fun `a repeat changes nothing and announces nothing again`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (colleague, colleagueEmail) = createUser()
        join(owner, firm, colleague, colleagueEmail, "accountant")
        absence(member(owner.id, firm, "partner"), membershipId(firm, owner.id), cover = membershipId(firm, colleague))

        deleteMe(colleague).andExpect { status { isAccepted() } }
        deleteMe(colleague).andExpect {
            status { isConflict() }
            jsonPath("$.code") { value("already_deleted") }
        }
        firmExit.leaveAll(colleague, EmailHashes.of(colleagueEmail))

        outbox("identity.member.deactivated.v1", firm) shouldHaveSize 1
        outbox("identity.member.absence_removed.v1", firm) shouldHaveSize 1
        outbox("identity.member.absence_set.v1", firm) shouldHaveSize 2
        absencesOf(firm) shouldHaveSize 1
    }
}
