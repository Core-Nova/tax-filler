package bg.taxfiller.practice

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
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

    private companion object {
        val REFUSED = 400..499
    }
}
