package bg.taxfiller.practice

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.practice.event.MemberEventsListener
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * AF56: who hears of a self sign-up that names nobody. The members who manage the firm are known from identity's member
 * events and from the members' own tokens, so a member identity never announced to this service (one who joined before
 * it kept roles) is reached, a role taken away later is followed, and a deactivated member is not told; with nobody
 * known, the member who last saved the page is. Random ids only.
 */
class MemberRoleTest : JourneyTestBase() {
    private fun recipients(firm: String): List<String> =
        notices(firm, "practice.lead.self_signup").last()["recipientIds"].map { it.asText() }

    private fun signUp(firm: String) = verified(firm, knownSignup(firm))

    @Test
    fun `roles come from the members' tokens too, and a role taken away or a deactivation is followed`() {
        val firm = newFirm()
        val partner = partner(firm)
        openPage(partner, emptyList())
        val earlier = unannounced(firm, "partner")
        get("public-page", earlier).status shouldBe 200

        signUp(firm)
        recipients(firm) shouldContainExactlyInAnyOrder listOf(partner.sub, earlier.sub)

        val demoted = Member(earlier.sub, firm, tokens.member(earlier.sub, firm, listOf("accountant")))
        get("public-page", demoted).status shouldBe 200
        signUp(firm)
        recipients(firm) shouldContainExactlyInAnyOrder listOf(partner.sub)

        val user = UUID.fromString(partner.sub)
        val off = MemberDeactivated(UUID.randomUUID(), FIXED_INSTANT, UUID.fromString(firm), user, UUID.randomUUID(), user, null)
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), someone(), 1))
        val before = notices(firm, "practice.lead.self_signup").size
        signUp(firm)
        // nobody who manages the firm is left, and the page's last editor is the deactivated partner: no notice
        notices(firm, "practice.lead.self_signup").size shouldBe before
    }

    @Test
    fun `a portal contact's token and a refused request teach no roles`() {
        val firm = newFirm()
        val partner = partner(firm)
        openPage(partner, emptyList())
        val contact = Member(someone(), firm, tokens.member(someone(), firm, listOf("contact")))
        (get("public-page", contact).status in REFUSED) shouldBe true
        val outsider = unannounced(firm, "reception")
        (putPage(outsider, mapOf("enabled" to false)).status in REFUSED) shouldBe true
        inFirm(firm) {
            jdbc
                .sql("select count(*) from member_role")
                .query(Int::class.java)
                .single()
        } shouldBe 1
    }

    @Test
    fun `with no member known to manage the firm, the member who last saved the page hears of it`() {
        val firm = newFirm()
        val partner = partner(firm)
        openPage(partner, emptyList())
        inFirm(firm) { jdbc.sql("delete from member_role").update() }
        signUp(firm)
        recipients(firm) shouldContainExactlyInAnyOrder listOf(partner.sub)
    }

    @Test
    fun `identity's role change is followed without waiting for the member's token`() {
        val firm = newFirm()
        val partner = partner(firm)
        val other = partner(firm)
        openPage(partner, emptyList())
        roleChanged(firm, other.sub, listOf("accountant"))
        signUp(firm)
        recipients(firm) shouldContainExactlyInAnyOrder listOf(partner.sub)
        roleChanged(firm, other.sub, listOf("partner"))
        signUp(firm)
        recipients(firm) shouldContainExactlyInAnyOrder listOf(partner.sub, other.sub)
    }

    @Test
    fun `the page's lead owner and members to tell may be any member seen active, by the join event or by their token`() {
        val firm = newFirm()
        val partner = partner(firm)
        val announced = accountant(firm)
        val earlier = unannounced(firm, "accountant")
        val never = unannounced(firm, "accountant")
        val leaver = accountant(firm)
        get("public-page", earlier).status shouldBe 200
        val user = UUID.fromString(leaver.sub)
        val off = MemberDeactivated(UUID.randomUUID(), FIXED_INSTANT, UUID.fromString(firm), user, UUID.randomUUID(), user, null)
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), someone(), 1))

        val refused =
            putPage(partner, mapOf("enabled" to false, "leadOwnerId" to never.sub, "notifyMemberIds" to listOf(announced.sub, leaver.sub)))
        refused.status shouldBe 400
        refused.body!!["errors"].map { it["field"].asText() } shouldContainExactlyInAnyOrder listOf("leadOwnerId", "notifyMemberIds[1]")

        val page =
            putPage(
                partner,
                mapOf(
                    "enabled" to true,
                    "slug" to slugFor(firm),
                    "leadOwnerId" to earlier.sub,
                    "notifyMemberIds" to listOf(announced.sub, earlier.sub),
                ),
            )
        page.status shouldBe 200
        signUp(firm)
        recipients(firm) shouldContainExactlyInAnyOrder listOf(earlier.sub)
    }

    private fun roleChanged(
        firm: String,
        sub: String,
        roles: List<String>,
    ) {
        val payload =
            mapOf(
                "eventId" to someone(),
                "occurredAt" to FIXED_INSTANT.toString(),
                "firmId" to firm,
                "actorId" to someone(),
                "memberId" to someone(),
                "userId" to sub,
                "roles" to roles,
            )
        memberEvents.onChanged(Event(MemberEventsListener.MEMBER_CHANGED, json.writeValueAsBytes(payload), someone(), 1))
    }

    private companion object {
        val REFUSED = 400..499
    }
}
