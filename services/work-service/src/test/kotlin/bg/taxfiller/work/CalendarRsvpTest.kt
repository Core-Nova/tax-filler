package bg.taxfiller.work

import bg.taxfiller.work.model.Response
import bg.taxfiller.work.service.RsvpCheck
import bg.taxfiller.work.service.RsvpClaims
import bg.taxfiller.work.service.RsvpKeys
import bg.taxfiller.work.service.RsvpTokens
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import io.kotest.matchers.types.shouldBeInstanceOf
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** AF16: the one-click answer links: bound to one meeting and attendee, signed with a rotatable key, expiring, single use. */
class CalendarRsvpTest : CalendarTestBase() {
    private val future = "2027-01-12T08:00:00Z"

    private fun booked(
        vararg guests: Member,
        start: String = future,
        end: String = "2027-01-12T09:00:00Z",
    ): String =
        post(
            "calendar/meetings",
            accountant(guests.first().firm),
            meetingBody(
                start,
                end,
                mapOf(
                    "attendees" to guests.map { attendee(it) },
                ),
            ),
        ).body!!["id"].asText()

    private fun inviteOf(
        meetingId: String,
        who: Member,
    ) = invites(meetingId).last { it["recipientId"].asText() == who.sub }

    @Test
    fun `the accept link records the answer once, the decline link of the same invitation is its own link`() {
        val firm = newFirm()
        val guest = accountant(firm).also { joined(it) }
        val id = booked(guest)
        val invite = inviteOf(id, guest)

        val accepted = rsvp(tokenOf(invite, "acceptLink"))
        accepted.status shouldBe 200
        accepted.body!!["response"].asText() shouldBe "accepted"
        accepted.body!!["meetingId"].asText() shouldBe id
        get("calendar/meetings/$id", guest).body!!["myResponse"].asText() shouldBe "accepted"

        // a replay changes nothing and says so
        rsvp(tokenOf(invite, "acceptLink")).code shouldBe "link_used"
        // the guest changed their mind by the other link, which is still good
        rsvp(tokenOf(invite, "declineLink")).body!!["response"].asText() shouldBe "declined"
        get("calendar/meetings/$id", guest).body!!["myResponse"].asText() shouldBe "declined"
        // and the old accept link does not bring the answer back
        rsvp(tokenOf(invite, "acceptLink")).code shouldBe "link_used"
        get("calendar/meetings/$id", guest).body!!["myResponse"].asText() shouldBe "declined"
    }

    @Test
    fun `a link that was altered, cut or made with another key is invalid and records nothing`() {
        val firm = newFirm()
        val guest = accountant(firm).also { joined(it) }
        val id = booked(guest)
        val token = tokenOf(inviteOf(id, guest))
        val (payload, signature) = token.split('.')

        rsvp(payload + "." + signature.reversed()).code shouldBe "link_invalid"
        rsvp(payload).code shouldBe "link_invalid"
        rsvp("$payload.").code shouldBe "link_invalid"
        rsvp("not-a-token").code shouldBe "link_invalid"
        rsvp("").status shouldBe 400
        // the payload changed to answer for someone else: the signature no longer fits
        val forged =
            java.util.Base64
                .getUrlDecoder()
                .decode(
                    payload,
                ).toString(Charsets.UTF_8)
                .replace("\"r\":\"accepted\"", "\"r\":\"declined\"")
        rsvp(
            java.util.Base64
                .getUrlEncoder()
                .withoutPadding()
                .encodeToString(forged.toByteArray()) + "." + signature,
        ).code shouldBe
            "link_invalid"
        get("calendar/meetings/$id", guest).body!!["myResponse"].asText() shouldBe "needs_action"
        rsvp(token).status shouldBe 200
    }

    @Test
    fun `a link past its end, one for a changed meeting and one for a cancelled meeting are refused`() {
        val firm = newFirm()
        val guest = accountant(firm).also { joined(it) }
        val organiser = accountant(firm)

        val past =
            post(
                "calendar/meetings",
                organiser,
                meetingBody(
                    "2026-12-01T08:00:00Z",
                    "2026-12-01T09:00:00Z",
                    mapOf(
                        "attendees" to listOf(attendee(guest)),
                    ),
                ),
            ).body!!["id"].asText()
        rsvp(tokenOf(inviteOf(past, guest))).code shouldBe "link_expired"

        val moved =
            post(
                "calendar/meetings",
                organiser,
                meetingBody(extra = mapOf("attendees" to listOf(attendee(guest)))),
            ).body!!["id"].asText()
        val old = tokenOf(inviteOf(moved, guest))
        put(
            "calendar/meetings/$moved",
            organiser,
            null,
            meetingBody(
                "2027-01-14T08:00:00Z",
                "2027-01-14T09:00:00Z",
                mapOf(
                    "attendees" to listOf(attendee(guest)),
                ),
            ),
        ).status shouldBe
            200
        rsvp(old).code shouldBe "link_superseded"
        rsvp(tokenOf(inviteOf(moved, guest))).status shouldBe 200

        val gone =
            post(
                "calendar/meetings",
                organiser,
                meetingBody(extra = mapOf("attendees" to listOf(attendee(guest)))),
            ).body!!["id"].asText()
        val token = tokenOf(inviteOf(gone, guest))
        post("calendar/meetings/$gone/cancel", organiser, emptyMap<String, Any>()).status shouldBe 200
        rsvp(token).code shouldBe "meeting_cancelled"

        // a guest taken off the meeting cannot answer for it any more
        val other = accountant(firm).also { joined(it) }
        val owner = accountant(firm)
        val own =
            post(
                "calendar/meetings",
                owner,
                meetingBody(extra = mapOf("attendees" to listOf(attendee(guest), attendee(other)))),
            ).body!!["id"].asText()
        val ownToken = tokenOf(inviteOf(own, guest))
        put("calendar/meetings/$own", owner, null, meetingBody(extra = mapOf("attendees" to listOf(attendee(other))))).status shouldBe 200
        rsvp(ownToken).code shouldBe "link_superseded"
    }

    @Test
    fun `a link answers only for its own attendee, in the firm it was made for`() {
        val firm = newFirm()
        val guest = accountant(firm).also { joined(it) }
        val rival = accountant(firm).also { joined(it) }
        val id = booked(guest, rival)
        rsvp(tokenOf(inviteOf(id, guest), "declineLink")).status shouldBe 200
        get("calendar/meetings/$id", guest).body!!["myResponse"].asText() shouldBe "declined"
        get("calendar/meetings/$id", rival).body!!["myResponse"].asText() shouldBe "needs_action"
    }

    @Test
    fun `tokens are signed with the active key, any listed key still verifies, and a removed key does not`() {
        val json = ObjectMapper()
        val now = Instant.parse("2026-12-18T10:00:00Z")
        val clock = Clock.fixed(now, ZoneOffset.UTC)
        val old = RsvpTokens(RsvpKeys.parse("k1:old-secret-key-0123456789"), json, clock)
        val rotated = RsvpTokens(RsvpKeys.parse("k2:new-secret-key-9876543210,k1:old-secret-key-0123456789"), json, clock)
        val dropped = RsvpTokens(RsvpKeys.parse("k2:new-secret-key-9876543210"), json, clock)
        val claims =
            RsvpClaims(UUID.randomUUID(), UUID.randomUUID(), someone(), Response.TENTATIVE, 4, now.plusSeconds(3600), UUID.randomUUID())

        val fromOld = old.issue(claims)
        rotated.check(fromOld).shouldBeInstanceOf<RsvpCheck.Valid>().claims shouldBe claims
        rotated.check(rotated.issue(claims)).shouldBeInstanceOf<RsvpCheck.Valid>()
        dropped.check(fromOld) shouldBe RsvpCheck.Invalid
        old.check(rotated.issue(claims)) shouldBe RsvpCheck.Invalid

        val later = RsvpTokens(RsvpKeys.parse("k1:old-secret-key-0123456789"), json, Clock.fixed(now.plusSeconds(7200), ZoneOffset.UTC))
        later.check(fromOld).shouldBeInstanceOf<RsvpCheck.Expired>()
        RsvpKeys.parse("k1:short").usable shouldBe false
        RsvpTokens(RsvpKeys.NONE, json, clock).available shouldBe false
    }
}
