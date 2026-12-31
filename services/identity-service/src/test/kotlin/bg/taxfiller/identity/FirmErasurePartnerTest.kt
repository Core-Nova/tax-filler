package bg.taxfiller.identity

import bg.taxfiller.security.Role
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.patch
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.util.UUID

/** V48 (ADR 0007): which partner may ask for a deletion, who confirms it, and which partners hear of it. */
class FirmErasurePartnerTest : FirmErasureTestBase() {
    @Test
    fun `the only partner confirms a day later, and an unconfirmed request expires`() {
        val sole = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(sole)
        val id = asked(partner(sole.id, firm))
        confirm(partner(sole.id, firm), id).refused(409, "confirmation_too_early")
        clock.advance(Duration.ofDays(1).plusMinutes(1))
        confirm(partner(sole.id, firm, recent = false), id).refused(403, "reauthentication_required")
        confirm(partner(sole.id, firm), id).andExpect { status { isOk() } }
        cancel(partner(sole.id, firm), id).andExpect { status { isOk() } }

        val forgotten = asked(partner(sole.id, firm))
        clock.advance(Duration.ofDays(7).plusMinutes(1))
        confirm(partner(sole.id, firm), forgotten).refused(409, "erasure_state")
        progress.tick()
        staff(forgotten)["status"].asText() shouldBe "expired"
    }

    private fun removePartner(
        by: Account,
        firm: String,
        who: UUID,
    ) {
        mvc
            .post("/v1/members/${membershipId(firm, who)}/transitions") {
                with(member(by.id, firm, "partner"))
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("to" to "inactive"))
            }.andExpect { status { isOk() } }
    }

    private fun takePartnerRole(
        by: Account,
        firm: String,
        who: UUID,
    ) {
        val id = membershipId(firm, who)
        val version =
            jdbc
                .sql("select version from membership where id = ?::uuid")
                .param(id)
                .query(Int::class.java)
                .single()
        mvc
            .patch("/v1/members/$id") {
                with(member(by.id, firm, "partner"))
                header("If-Match", "\"$version\"")
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("roles" to listOf("accountant")))
            }.andExpect { status { isOk() } }
    }

    @Test
    fun `a partner removed before the request still counts, until a whole waiting time has passed`() {
        val (first, second, firm) = firmOfTwo()
        removePartner(first, firm, second)
        passes(20)
        val id = asked(partner(first.id, firm))
        passes(1)
        confirm(partner(first.id, firm), id).refused(409, "second_partner_required")
        cancel(partner(first.id, firm), id).andExpect { status { isOk() } }

        passes(10)
        val later = asked(partner(first.id, firm))
        passes(1)
        confirm(partner(first.id, firm), later).andExpect { status { isOk() } }
    }

    @Test
    fun `a partner removed after the request, or whose role was taken away, still counts`() {
        val (first, second, firm) = firmOfTwo()
        val id = asked(partner(first.id, firm))
        removePartner(first, firm, second)
        passes(1)
        confirm(partner(first.id, firm), id).refused(409, "second_partner_required")

        val (other, demoted, elsewhere) = firmOfTwo()
        takePartnerRole(other, elsewhere, demoted)
        val request = asked(partner(other.id, elsewhere), client)
        passes(1)
        confirm(partner(other.id, elsewhere), request).refused(409, "second_partner_required")
        confirm(partner(demoted, elsewhere), request).refused(403, "partner_only")
    }

    @Test
    fun `a firm that always had one partner is not held up by members who were none`() {
        val sole = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(sole)
        val (accountant, email) = createUser(Role.ACCOUNTANT)
        join(sole, firm, accountant, email, "accountant")
        removePartner(sole, firm, accountant)
        val id = asked(partner(sole.id, firm))
        passes(1)
        confirm(partner(sole.id, firm), id).andExpect { status { isOk() } }
        notices(firm) shouldBe emptyList()
    }

    /** What the other partners were told: the key and who got it, in order. */
    private fun notices(firm: String): List<Pair<String, Set<String>>> =
        outbox("notify.requested", firm).map { n ->
            n["refs"].size() shouldBe 0
            n["actorId"].isNull shouldBe true
            n["eventKey"].asText() to n["recipientIds"].map { it.asText() }.toSet()
        }

    @Test
    fun `the other partners, and one removed lately, hear of the request, the confirmation and the cancellation`() {
        val (first, second, firm) = firmOfTwo()
        val (third, email) = createUser(Role.ACCOUNTANT)
        join(first, firm, third, email, "partner")
        removePartner(first, firm, third)
        val id = asked(partner(first.id, firm), client)
        confirm(partner(second, firm), id).andExpect { status { isOk() } }
        cancel(partner(first.id, firm), id).andExpect { status { isOk() } }
        notices(firm) shouldBe
            listOf(
                "firm.deletion_requested" to setOf(second.toString(), third.toString()),
                "firm.deletion_confirmed" to setOf(first.id.toString(), third.toString()),
                "firm.deletion_cancelled" to setOf(second.toString(), third.toString()),
            )
        passes(31)
        asked(partner(first.id, firm), client)
        notices(firm).last() shouldBe ("firm.deletion_requested" to setOf(second.toString()))
    }

    @Test
    fun `only an active partner in person who just signed in may ask, and only about their own firm`() {
        val (first, second, firm) = firmOfTwo()
        val (accountant, email) = createUser(Role.ACCOUNTANT)
        join(first, firm, accountant, email, "accountant")
        ask(partner(accountant, firm, roles = listOf("accountant"))).andExpect { status { isForbidden() } }
        // the token still says partner, the membership does not
        ask(partner(accountant, firm)).refused(403, "partner_only")
        ask(partner(first.id, firm, recent = false)).refused(403, "reauthentication_required")
        // a delegated token gets no further than the guard, which knows no such firm for it
        ask(partner(first.id, firm, actor = second)).andExpect { status { isNotFound() } }
        ask(partner(first.id, firm), handover = "whatever").refused(400, "validation_failed")

        val id = asked(partner(first.id, firm))
        val stranger = accountWithSecondFactor(Role.ACCOUNTANT)
        val elsewhere = createFirm(stranger)
        confirm(partner(stranger.id, elsewhere), id).refused(404, "erasure_not_found")
        cancel(partner(stranger.id, elsewhere), id).refused(404, "erasure_not_found")
        cancel(partner(first.id, firm), "no-id").refused(404, "erasure_not_found")
    }
}
