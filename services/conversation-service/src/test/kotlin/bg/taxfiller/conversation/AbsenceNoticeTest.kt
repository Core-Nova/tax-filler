package bg.taxfiller.conversation

import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.records.AbsenceCover
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * Absence cover for client messages (AF05, flag `firm.absence_cover`): while a client's lead is away, a contact's chat
 * message and mail in a thread filed to the client go to the cover, the contact sees the away notice, the sender of the
 * mail gets one auto-reply per thread and absence, and the returning lead is told what was handled.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, COVER_ON, SWEEP_OFF, SECRET_ON, SCHEDULE_OFF])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class AbsenceNoticeTest : ConversationTestBase() {
    private val today = AbsenceCover.dayOf(Instant.now())

    private fun leadOf(
        firm: String,
        client: String,
        lead: Member?,
        backup: Member? = null,
    ) {
        val event =
            ClientAccessChanged(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                null,
                UUID.fromString(client),
                false,
                listOfNotNull(lead?.sub, backup?.sub),
                lead?.sub,
                backup?.sub,
            )
        practice.onClientAccessChanged(
            Event(PracticeEvents.CLIENT_ACCESS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    private fun away(
        who: Member,
        membership: UUID,
        cover: UUID?,
        from: LocalDate = today,
        to: LocalDate = today.plusDays(2),
    ) {
        val event =
            MemberAbsenceSet(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(who.firm),
                UUID.randomUUID(),
                membership,
                UUID.randomUUID(),
                from,
                to,
                cover,
            )
        memberEvents.onAbsenceSet(Event(FirmEvents.ABSENCE_SET, json.writeValueAsBytes(event), event.eventId.toString(), 1))
    }

    /**
     * A firm with a lead and a cover, a client the lead leads and a filed e-mail thread; the lead is away with the cover.
     * With [named] false the absence names no cover and the cover is the client group's backup instead (AF04).
     */
    private inner class Scene(
        absent: Boolean = true,
        named: Boolean = true,
    ) {
        val firm = newFirm()
        val lead = accountant(firm)
        val cover = accountant(firm)
        val client = someone()
        val token: String
        val firstMessageId = "<${someone()}@mail.example.test>"
        val leadMembership: UUID
        val coverMembership: UUID

        init {
            leadMembership = joined(lead)
            coverMembership = joined(cover)
            if (named) leadOf(firm, client, lead) else leadOf(firm, client, lead, backup = cover)
            val (_, inboundToken) = newMailbox(partner(firm))
            token = inboundToken
            inbound(token, mail(messageId = firstMessageId)).status shouldBe 202
            val item = get("triage-items", lead).body!!["items"][0]
            postAt("triage-items/${item["id"].asText()}/file", lead, "\"1\"", mapOf("clientId" to client)).status shouldBe 200
            if (absent) away(lead, leadMembership, if (named) coverMembership else null)
        }

        fun reply(from: String = "anna@example.test"): Int =
            inbound(token, mail(extra = mapOf("inReplyTo" to firstMessageId, "from" to from))).status

        fun items(
            who: Member,
            filter: String = "",
        ) = get("triage-items$filter", who).body!!["items"]
    }

    @Test
    fun `mail in a filed thread goes to the cover, and the sender gets one auto-reply per thread`() {
        val scene = Scene()
        val before = mailServer.sent.size
        scene.reply() shouldBe 202
        val routed = scene.items(scene.cover, "?coveredFor=${scene.lead.sub}")
        routed.size() shouldBe 1
        routed[0]["data"]["assigneeId"].asText() shouldBe scene.cover.sub
        routed[0]["status"]["key"].asText() shouldBe "assigned"
        mailServer.sent.size shouldBe before + 1
        val reply = mailServer.sent.last()
        reply.to shouldBe listOf("anna@example.test")
        reply.inReplyTo!!.endsWith("@mail.example.test>") shouldBe true
        reply.body.contains(
            today.plusDays(2).format(
                java.time.format.DateTimeFormatter
                    .ofPattern("dd.MM.yyyy"),
            ),
        ) shouldBe true
        scene.reply() shouldBe 202
        mailServer.sent.size shouldBe before + 1
        scene.items(scene.cover, "?coveredFor=${scene.lead.sub}").size() shouldBe 2
    }

    @Test
    fun `no auto-reply to a machine address or when the lead is not away, and nothing is rerouted`() {
        val present = Scene(absent = false)
        val before = mailServer.sent.size
        present.reply() shouldBe 202
        present.items(present.cover, "?coveredFor=${present.lead.sub}").size() shouldBe 0
        mailServer.sent.size shouldBe before
        val away = Scene()
        away.reply("no-reply@example.test") shouldBe 202
        mailServer.sent.size shouldBe before
    }

    @Test
    fun `a refused hand-over gives the claim back, so the next message tries again`() {
        val scene = Scene()
        val before = mailServer.sent.size
        mailServer.failing = true
        try {
            scene.reply() shouldBe 202
        } finally {
            mailServer.failing = false
        }
        mailServer.sent.size shouldBe before
        scene.reply() shouldBe 202
        mailServer.sent.size shouldBe before + 1
    }

    @Test
    fun `a contact's chat message becomes an item for the cover, and the contact sees who is away until when`() {
        val scene = Scene()
        val contact = contact(scene.firm, scene.client)
        val notice = get("away?client=${scene.client}", contact).body!!
        notice["away"].asBoolean() shouldBe true
        notice["memberId"].asText() shouldBe scene.lead.sub
        notice["coverId"].asText() shouldBe scene.cover.sub
        notice["until"].asText() shouldBe today.plusDays(2).toString()
        create("messages", contact, mapOf("clientId" to scene.client, "body" to "Example chat text")).status shouldBe 201
        val routed = scene.items(scene.cover, "?coveredFor=${scene.lead.sub}")
        routed.size() shouldBe 1
        routed[0]["data"]["clientId"].asText() shouldBe scene.client
        routed[0]["status"]["key"].asText() shouldBe "assigned"
        get("away?client=${someone()}", contact).status shouldNotBe 200
    }

    @Test
    fun `the notice is off when the lead is present, and a member may read it too`() {
        val scene = Scene(absent = false)
        val contact = contact(scene.firm, scene.client)
        get("away?client=${scene.client}", contact).body!!["away"].asBoolean() shouldBe false
        get("away?client=${scene.client}", scene.cover).body!!["away"].asBoolean() shouldBe false
        create("messages", contact, mapOf("clientId" to scene.client, "body" to "Example chat text")).status shouldBe 201
        scene.items(scene.cover, "?coveredFor=${scene.lead.sub}").size() shouldBe 0
    }

    @Test
    fun `with no cover named, the client group's backup takes the lead's messages, unless away too`() {
        val scene = Scene(named = false)
        val before = mailServer.sent.size
        scene.reply() shouldBe 202
        val routed = scene.items(scene.cover, "?coveredFor=${scene.lead.sub}")
        routed.size() shouldBe 1
        routed[0]["data"]["assigneeId"].asText() shouldBe scene.cover.sub
        mailServer.sent.size shouldBe before + 1
        mailServer.sent
            .last()
            .body
            .contains("A colleague will reply") shouldBe true
        get("away?client=${scene.client}", scene.cover).body!!["coverId"].asText() shouldBe scene.cover.sub

        val both = Scene(named = false)
        away(both.cover, both.coverMembership, null)
        both.reply() shouldBe 202
        both.items(both.cover, "?coveredFor=${both.lead.sub}").size() shouldBe 0
    }

    @Test
    fun `when the lead left the firm, the backup takes the client's messages and nobody is shown as away`() {
        val scene = Scene(absent = false, named = false)
        val firmId = UUID.fromString(scene.firm)
        val user = UUID.fromString(scene.lead.sub)
        val off = MemberDeactivated(UUID.randomUUID(), Instant.now(), firmId, user, scene.leadMembership, user, null)
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), off.eventId.toString(), 1))
        val before = mailServer.sent.size
        scene.reply() shouldBe 202
        scene.items(scene.cover, "?coveredFor=${scene.lead.sub}")[0]["data"]["assigneeId"].asText() shouldBe scene.cover.sub
        mailServer.sent.size shouldBe before
        val contact = contact(scene.firm, scene.client)
        get("away?client=${scene.client}", contact).body!!["away"].asBoolean() shouldBe false
        create("messages", contact, mapOf("clientId" to scene.client, "body" to "Example chat text")).status shouldBe 201
        scene.items(scene.cover, "?coveredFor=${scene.lead.sub}").size() shouldBe 2
    }

    @Test
    fun `the returning lead gets what the cover handled, and only their own`() {
        val scene = Scene()
        scene.reply() shouldBe 202
        val membership =
            inFirm(scene.firm) {
                jdbc
                    .sql("select membership_id from member_directory where account_sub = ?")
                    .param(scene.lead.sub)
                    .query(UUID::class.java)
                    .single()
            }
        inFirm(scene.firm) {
            // the absence ended yesterday: move its dates back
            jdbc
                .sql("update member_absence set from_date = ?, to_date = ? where membership_id = ?")
                .params(java.sql.Date.valueOf(today.minusDays(3)), java.sql.Date.valueOf(today.minusDays(1)), membership)
                .update()
        }
        val summary = get("hand-back", scene.lead).body!!["summary"]
        summary["triageItemIds"].size() shouldBe 1
        summary["threadIds"].size() shouldBe 1
        summary["itemsOpen"].asInt() shouldBe 1
        summary["coverId"].asText() shouldBe scene.cover.sub
        get("hand-back", scene.cover).body!!["summary"].isNull shouldBe true
        get("hand-back", accountant(newFirm())).body!!["summary"].isNull shouldBe true
    }
}
