package bg.taxfiller.conversation

import bg.taxfiller.conversation.service.SnoozeSweepService
import bg.taxfiller.messaging.ConversationEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberAbsenceRemoved
import bg.taxfiller.messaging.MemberAbsenceSet
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.records.AbsenceCover
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Absence and cover (AF05): who gets an item the snooze sweep wakes, and how the returning member finds it. */
class AbsenceCoverTest : ConversationTestBase() {
    @Autowired lateinit var sweep: SnoozeSweepService

    private val today = AbsenceCover.dayOf(Instant.now())

    private fun event(
        subject: String,
        payload: Any,
        id: UUID,
    ) = Event(subject, json.writeValueAsBytes(payload), id.toString(), 1)

    private fun announce(event: MemberAbsenceSet) = memberEvents.onAbsenceSet(event(FirmEvents.ABSENCE_SET, event, event.eventId))

    /** identity announces that [who] ([membership]) is away from [from] to [to], covered by membership [cover]. */
    private fun away(
        who: Member,
        membership: UUID,
        cover: UUID?,
        from: LocalDate = today,
        to: LocalDate = today,
    ): MemberAbsenceSet {
        val firm = UUID.fromString(who.firm)
        val event =
            MemberAbsenceSet(UUID.randomUUID(), Instant.now(), firm, UUID.randomUUID(), membership, UUID.randomUUID(), from, to, cover)
        announce(event)
        return event
    }

    private fun back(
        absence: MemberAbsenceSet,
        firm: UUID = absence.firmId,
    ) {
        val event = MemberAbsenceRemoved(UUID.randomUUID(), Instant.now(), firm, absence.actorId, absence.memberId, absence.absenceId)
        memberEvents.onAbsenceRemoved(event(FirmEvents.ABSENCE_REMOVED, event, event.eventId))
    }

    /** An item assigned to [assignee] (filed to [clientId]) and snoozed until a moment that has passed. */
    private fun dueItem(
        assignee: Member,
        clientId: String? = null,
    ): Answer {
        val item = newItem(assignee)
        val path = "triage-items/${item.id}"
        val filed = if (clientId == null) item else postAt("$path/file", assignee, item.ifMatch(), mapOf("clientId" to clientId))
        val assigned = postAt("$path/assign", assignee, filed.ifMatch(), mapOf("assigneeId" to assignee.sub))
        val until = Instant.now().plusSeconds(3600).toString()
        val snoozed = postAt("$path/snooze", assignee, assigned.ifMatch(), mapOf("until" to until))
        snoozed.status shouldBe 200
        inFirm(assignee.firm) {
            jdbc
                .sql("update triage_item set data = jsonb_set(data, '{snoozedUntil}', to_jsonb(?::text)) where id = ?")
                .params(Instant.now().minusSeconds(5).toString(), UUID.fromString(item.id))
                .update()
        }
        return snoozed
    }

    /** Wakes [item] and reads it as [who]. */
    private fun woken(
        item: Answer,
        who: Member,
    ): Answer {
        sweep.runOnce(500)
        val woke = get("triage-items/${item.id}", who)
        woke.body!!["status"]["key"].asText() shouldBe "assigned"
        return woke
    }

    private fun staysWith(
        member: Member,
        item: Answer,
    ) {
        val data = woken(item, member).body!!["data"]
        data["assigneeId"].asText() shouldBe member.sub
        data.has("coveredFor") shouldBe false
    }

    @Test
    fun `an item waking for a member who is away goes to their cover, and the list finds it by who was away`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        val untouched = newItem(anna)
        postAt("triage-items/${untouched.id}/assign", anna, untouched.ifMatch(), mapOf("assigneeId" to anna.sub)).status shouldBe 200
        announce(away(anna, joined(anna), joined(boris)))

        val item = dueItem(anna)
        val woke = woken(item, boris)
        woke.body!!["data"]["assigneeId"].asText() shouldBe boris.sub
        woke.body["data"]["coveredFor"].asText() shouldBe anna.sub
        woke.version shouldBe item.version + 1
        val line = get("triage-items/${item.id}/history", anna).body!!["items"][0]
        line["actorId"].asText() shouldBe "system"
        line["changes"].map { it.asText() } shouldContainExactly listOf("assigneeId", "coveredFor", "snoozedUntil")
        outboxWhere(ConversationEvents.TRIAGE_ITEM_CHANGED, "itemId", item.id).last()["assigneeId"].asText() shouldBe boris.sub

        get("triage-items?coveredFor=${anna.sub}", anna).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(item.id)
        get("triage-items?coveredFor=${boris.sub}", anna).body!!["items"].size() shouldBe 0
        get("triage-items?coveredFor=${anna.sub}", accountant(newFirm())).body!!["items"].size() shouldBe 0
        // assigned before the absence: it stays, and the cover finds it by the assignee filter
        get("triage-items?assignee=${anna.sub}", boris).body!!["items"].map { it["id"].asText() } shouldContainExactly
            listOf(untouched.id)

        // a person's choice is kept, even of someone who is away, and what was covered stays on record
        val chosen = postAt("triage-items/${item.id}/assign", boris, woke.ifMatch(), mapOf("assigneeId" to anna.sub))
        chosen.body!!["data"]["assigneeId"].asText() shouldBe anna.sub
        chosen.body["data"]["coveredFor"].asText() shouldBe anna.sub
    }

    @Test
    fun `only today's absence counts, a removed one never comes back, and the cover must be active`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        val (annas, boriss) = joined(anna) to joined(boris)
        away(anna, annas, boriss, today.minusDays(5), today.minusDays(1))
        away(anna, annas, boriss, today.plusDays(1), today.plusDays(5))
        away(anna, annas, null)
        staysWith(anna, dueItem(anna))

        val gone = away(anna, annas, boriss)
        back(gone, UUID.fromString(newFirm()))
        woken(dueItem(anna), anna).body!!["data"]["assigneeId"].asText() shouldBe boris.sub
        repeat(2) { back(gone) }
        announce(gone)
        staysWith(anna, dueItem(anna))

        away(anna, annas, boriss)
        val off =
            MemberDeactivated(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                UUID.randomUUID(),
                boriss,
                UUID.fromString(boris.sub),
                null,
            )
        memberEvents.onDeactivated(event(FirmEvents.MEMBER_DEACTIVATED, off, off.eventId))
        staysWith(anna, dueItem(anna))
    }

    @Test
    fun `two members covering each other keep their own items, and a cover who is away hands on once`() {
        val firm = newFirm()
        val (anna, boris, vera) = List(3) { accountant(firm) }
        val (annas, boriss, veras) = listOf(anna, boris, vera).map(::joined)
        away(anna, annas, boriss)
        val mutual = away(boris, boriss, annas)
        staysWith(anna, dueItem(anna))
        staysWith(boris, dueItem(boris))
        back(mutual)
        away(boris, boriss, veras)
        val data = woken(dueItem(anna), anna).body!!["data"]
        data["assigneeId"].asText() shouldBe vera.sub
        data["coveredFor"].asText() shouldBe anna.sub
    }

    @Test
    fun `a cover who may not see the restricted client does not get its item`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        away(anna, joined(anna), joined(boris))
        val client = someone()
        restrict(firm, client, anna.sub)
        staysWith(anna, dueItem(anna, client))
        restrict(firm, client, anna.sub, boris.sub)
        woken(dueItem(anna, client), anna).body!!["data"]["assigneeId"].asText() shouldBe boris.sub
    }

    @Test
    fun `an absence naming the accounts needs no joined event, and its rows stay in the firm`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        val announced =
            MemberAbsenceSet(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                today,
                today,
                UUID.randomUUID(),
                UUID.fromString(anna.sub),
                UUID.fromString(boris.sub),
            )
        announce(announced)
        woken(dueItem(anna), anna).body!!["data"]["assigneeId"].asText() shouldBe boris.sub
        listOf("member_directory" to 2, "member_absence" to 1).forEach { (table, rows) ->
            count(table, firm) shouldBe rows
            count(table, newFirm()) shouldBe 0
            count(table, null) shouldBe 0
            inFirm(newFirm()) { jdbc.sql("update $table set membership_id = membership_id").update() } shouldBe 0
        }
    }

    @Test
    fun `to-task says whether a person chose the assignee`() {
        val firm = newFirm()
        val (anna, boris) = accountant(firm) to accountant(firm)
        chosenIn(boris, assignee = anna, input = emptyMap()) shouldBe false
        chosenIn(boris, assignee = anna, input = mapOf("assigneeId" to anna.sub)) shouldBe true
        chosenIn(anna, assignee = anna, input = emptyMap()) shouldBe true
        chosenIn(anna, assignee = null, input = emptyMap()) shouldBe true
    }

    /** `assigneeChosen` of the command [who]'s to-task with [input] issues for an item assigned to [assignee]. */
    private fun chosenIn(
        who: Member,
        assignee: Member?,
        input: Map<String, Any?>,
    ): Boolean {
        val item = newItem(who)
        val path = "triage-items/${item.id}"
        val ready = if (assignee == null) item else postAt("$path/assign", who, item.ifMatch(), mapOf("assigneeId" to assignee.sub))
        val done = postAt("$path/to-task", who, ready.ifMatch(), input)
        val taskId = done.body!!["data"]["taskId"].asText()
        return outboxWhere(WorkEvents.CREATE_TASK, "taskId", taskId).single()["assigneeChosen"].asBoolean()
    }

    private fun count(
        table: String,
        firm: String?,
    ): Int = inFirm(firm) { jdbc.sql("select count(*) from $table").query(Int::class.java).single() }
}
