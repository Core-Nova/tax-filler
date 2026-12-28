package bg.taxfiller.practice

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.practice.event.MemberEventsListener
import bg.taxfiller.practice.service.MemberRoleSync
import bg.taxfiller.security.Principal
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.Base64
import java.util.UUID

/**
 * AF56: who hears of a self sign-up that names nobody. The members who manage the firm are known from identity's member
 * events and from the members' own tokens, so a member identity never announced to this service (one who joined before
 * it kept roles) is reached, a role taken away later is followed, and a deactivated member is not told; with nobody
 * known, the member who last saved the page is. Random ids only.
 */
class MemberRoleTest : JourneyTestBase() {
    @Autowired lateinit var roleSync: MemberRoleSync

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
    fun `an older role change that comes late does not give the earlier roles back`() {
        val firm = newFirm()
        val member = accountant(firm)
        roleChanged(firm, member.sub, listOf("read-only"), FIXED_INSTANT.plusSeconds(60))
        roleChanged(firm, member.sub, listOf("partner"), FIXED_INSTANT.plusSeconds(30))
        rolesOf(firm, member.sub) shouldBe "{read-only}"
        roleChanged(firm, member.sub, listOf("partner"), FIXED_INSTANT.plusSeconds(90))
        rolesOf(firm, member.sub) shouldBe "{partner}"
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

    @Test
    fun `a token issued before identity's role change does not write the old roles back`() {
        val firm = newFirm()
        val partner = partner(firm)
        val other = partner(firm)
        openPage(partner, emptyList())
        val issued = issuedAt(other.token)
        roleChanged(firm, other.sub, listOf("accountant"), issued.plusSeconds(1))
        get("public-page", other).status shouldBe 200
        signUp(firm)
        recipients(firm) shouldContainExactlyInAnyOrder listOf(partner.sub)
    }

    @Test
    fun `a token issued after identity's role change counts`() {
        val firm = newFirm()
        val partner = partner(firm)
        val other = partner(firm)
        openPage(partner, emptyList())
        roleChanged(firm, other.sub, listOf("accountant"), issuedAt(other.token).minusSeconds(60))
        get("public-page", other).status shouldBe 200
        signUp(firm)
        recipients(firm) shouldContainExactlyInAnyOrder listOf(partner.sub, other.sub)
    }

    @Test
    fun `a token issued before a deactivation teaches nothing, one issued after it is no reactivation`() {
        val firm = newFirm()
        val stale = unannounced(firm, "partner")
        deactivated(firm, stale.sub, issuedAt(stale.token).plusSeconds(1))
        roleSync.seen(principalOf(stale, "partner"), issuedAt(stale.token))
        rolesOf(firm, stale.sub) shouldBe null

        val later = unannounced(firm, "partner")
        deactivated(firm, later.sub, issuedAt(later.token).minusSeconds(60))
        roleSync.seen(principalOf(later, "partner"), issuedAt(later.token))
        rolesOf(firm, later.sub) shouldBe "{partner}"
        val partner = partner(firm)
        val refused = putPage(partner, mapOf("enabled" to false, "leadOwnerId" to later.sub))
        refused.body!!["errors"].map { it["field"].asText() } shouldContainExactlyInAnyOrder listOf("leadOwnerId")
    }

    private fun issuedAt(token: String): Instant =
        Instant.ofEpochSecond(json.readTree(Base64.getUrlDecoder().decode(token.split('.')[1]))["iat"].asLong())

    private fun principalOf(
        who: Member,
        vararg roles: String,
    ): Principal = Principal(who.sub, null, emptySet(), emptySet(), emptySet(), null, null, ws = who.firm, wsRoles = roles.toSet())

    private fun rolesOf(
        firm: String,
        sub: String,
    ): String? =
        inFirm(firm) {
            jdbc
                .sql("select roles::text from member_role where member_sub = ?")
                .param(sub)
                .query(String::class.java)
                .optional()
                .orElse(null)
        }

    private fun deactivated(
        firm: String,
        sub: String,
        at: Instant,
    ) {
        val user = UUID.fromString(sub)
        val off = MemberDeactivated(UUID.randomUUID(), at, UUID.fromString(firm), user, UUID.randomUUID(), user, null)
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), someone(), 1))
    }

    private fun roleChanged(
        firm: String,
        sub: String,
        roles: List<String>,
        at: Instant = FIXED_INSTANT,
    ) {
        val payload =
            mapOf(
                "eventId" to someone(),
                "occurredAt" to at.toString(),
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
