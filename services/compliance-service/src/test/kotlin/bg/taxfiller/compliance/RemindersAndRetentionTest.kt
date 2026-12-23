package bg.taxfiller.compliance

import bg.taxfiller.compliance.service.IdExpiryService
import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.compliance.service.ReviewReminderService
import bg.taxfiller.messaging.ClientStatusChanged
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.MemberDeactivated
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.PracticeEvents
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

/** The re-review reminders and the retention of former clients' files, driven by the sweeps and practice's events. */
class RemindersAndRetentionTest : ComplianceTestBase() {
    @Autowired lateinit var reminders: ReviewReminderService

    @Autowired lateinit var retention: RetentionService

    @Autowired lateinit var idExpiry: IdExpiryService

    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val today: LocalDate get() = LocalDate.now(ZoneId.of("Europe/Sofia"))

    /** An approved file prepared by [preparer] and approved by [reviewer]. */
    private fun approvedFile(
        preparer: Member,
        reviewer: Member,
        clientId: String = someone(),
    ): Answer {
        val file = newFile(preparer, low, clientId)
        val submitted = move("aml-files/${file.id}", preparer, completeChecks(file, preparer).ifMatch(), "submitted")
        return move("aml-files/${file.id}", reviewer, submitted.ifMatch(), "approved").also { it.status shouldBe 200 }
    }

    private fun setNextReview(
        file: Answer,
        firm: String,
        date: LocalDate,
    ) {
        inFirm(firm) {
            jdbc
                .sql("update aml_file set data = jsonb_set(data, '{nextReview}', to_jsonb(cast(? as text))) where id = cast(? as uuid)")
                .params(date.toString(), file.id)
                .update()
        }
    }

    private fun notifications(fileId: String): List<JsonNode> =
        jdbc
            .sql(
                "select payload::text from outbox_event where subject = ? and payload -> 'refs' ->> 'amlFileId' = ? order by created_at, id",
            ).params(NotifyContract.REQUESTED, fileId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    private fun runReminders() {
        while (reminders.runOnce(BATCH) == BATCH) {
            // other tests' files may be due as well
        }
    }

    private fun statusChanged(
        firm: String,
        clientId: String,
        from: String,
        to: String,
        // test-quality: allow-clock keepUntil is the event date plus five years, compared with the real day
        at: Instant = Instant.now(),
    ) {
        val event = ClientStatusChanged(UUID.randomUUID(), at, UUID.fromString(firm), null, UUID.fromString(clientId), from, to)
        practice.onClientStatusChanged(
            Event(PracticeEvents.CLIENT_STATUS_CHANGED, json.writeValueAsBytes(event), event.eventId.toString(), 1),
        )
    }

    @Test
    fun `a file due within the lead is reminded once, and moves to re-review on its date`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val file = approvedFile(preparer, reviewer)
        runReminders()
        outboxWhere(ComplianceEvents.AML_REREVIEW_DUE, "amlFileId", file.id).size shouldBe 0

        setNextReview(file, firm, today.plusDays(10))
        runReminders()
        runReminders()
        val due = outboxWhere(ComplianceEvents.AML_REREVIEW_DUE, "amlFileId", file.id)
        due.size shouldBe 1
        due[0].has("actorId") shouldBe false
        due[0]["clientId"].asText() shouldBe file.body!!["data"]["clientId"].asText()
        val notice = notifications(file.id).single()
        notice["eventKey"].asText() shouldBe "compliance.aml.rereview_due"
        notice["recipientAudience"].asText() shouldBe "member"
        notice["recipientIds"].map { it.asText() } shouldContainExactlyInAnyOrder listOf(preparer.sub, reviewer.sub)
        notice["refs"].fieldNames().asSequence().toList() shouldContainExactlyInAnyOrder listOf("amlFileId", "clientId")
        get("aml-files/${file.id}", preparer).body!!["status"]["key"].asText() shouldBe "approved"

        setNextReview(file, firm, today.minusDays(1))
        runReminders()
        val moved = get("aml-files/${file.id}", preparer)
        moved.body!!["status"]["key"].asText() shouldBe "rereview"
        moved.body!!["data"]["checks"].all { !it["done"].asBoolean() } shouldBe true
        historyMoves("aml-files/${file.id}", preparer).first() shouldBe "rereview"
        get("aml-files/${file.id}/history", preparer).body!!["items"][0]["actorId"].asText() shouldBe "system"
        outboxWhere(ComplianceEvents.AML_REREVIEW_DUE, "amlFileId", file.id).size shouldBe 2
        runReminders()
        outboxWhere(ComplianceEvents.AML_REREVIEW_DUE, "amlFileId", file.id).size shouldBe 2
    }

    @Test
    fun `with firm aml_id_expiry off an identity document near expiry is kept but not announced`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val file = newFile(preparer, low)
        val expires = LocalDate.parse("2032-03-01")
        addPart(
            "aml-files/${file.id}/documents",
            preparer,
            file.ifMatch(),
            mapOf("documentId" to someone(), "kind" to "id_card", "expiresOn" to expires.toString()),
        ).status shouldBe 201
        val checked = completeChecks(get("aml-files/${file.id}", preparer), preparer)
        move("aml-files/${file.id}", preparer, checked.ifMatch(), "submitted").status shouldBe 200
        idExpiry.runOn(expires, BATCH) shouldBe 0
        notifications(file.id).size shouldBe 0
    }

    @Test
    fun `a deactivated member gets no reminder`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val file = approvedFile(preparer, reviewer)
        val off =
            MemberDeactivated(
                UUID.randomUUID(),
                FIXED_INSTANT,
                UUID.fromString(firm),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.fromString(preparer.sub),
                null,
            )
        memberEvents.onDeactivated(Event(FirmEvents.MEMBER_DEACTIVATED, json.writeValueAsBytes(off), off.eventId.toString(), 1))
        setNextReview(file, firm, today.plusDays(5))
        runReminders()
        notifications(file.id).single()["recipientIds"].map { it.asText() } shouldContainExactly listOf(reviewer.sub)
    }

    @Test
    fun `a former client's files get keepUntil, lose it when the client returns, and a redelivery changes nothing`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val approved = approvedFile(accountant, accountant(firm), client)
        statusChanged(firm, client, "leaving", "former")
        val kept = get("aml-files/${approved.id}", accountant)
        kept.body!!["data"]["keepUntil"].asText() shouldBe today.plusYears(5).toString()
        kept.version shouldBe approved.version + 1
        val line = get("aml-files/${approved.id}/history", accountant).body!!["items"][0]
        line["actorId"].asText() shouldBe "system"
        line["changes"].map { it.asText() } shouldContainExactly listOf("keepUntil")
        statusChanged(firm, client, "leaving", "former")
        get("aml-files/${approved.id}", accountant).version shouldBe kept.version

        statusChanged(firm, client, "former", "client")
        get("aml-files/${approved.id}", accountant).body!!["data"].has("keepUntil") shouldBe false
        statusChanged(firm, client, "prospect", "client")
        get("aml-files/${approved.id}", accountant).version shouldBe kept.version + 1
    }

    @Test
    fun `the retention sweep deletes a file whose keepUntil has passed, with its sealed fields and history`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val gone = newFile(accountant, low, client)
        addPart("aml-files/${gone.id}/owners", accountant, gone.ifMatch(), mapOf("name" to "Примерно Име", "sharePercent" to "100"))
            .status shouldBe 201
        val stays = newFile(accountant, low)
        // test-quality: allow-clock the retention sweep judges the end date by the real time
        val ended = ZonedDateTime.now().minusYears(6).toInstant()
        statusChanged(firm, client, "leaving", "former", ended)
        val keepUntil = LocalDate.ofInstant(ended, ZoneId.of("Europe/Sofia")).plusYears(5)
        get("aml-files/${gone.id}", accountant).body!!["data"]["keepUntil"].asText() shouldBe keepUntil.toString()

        while (retention.runOnce(BATCH) == BATCH) {
            // other tests' files may be past their retention as well
        }
        get("aml-files/${gone.id}", accountant).status shouldBe 404
        get("aml-files/${stays.id}", accountant).status shouldBe 200
        val left = { table: String ->
            inFirm(firm) {
                jdbc
                    .sql("select count(*) from $table where record_id = cast(? as uuid)")
                    .param(gone.id)
                    .query(Int::class.java)
                    .single()
            }
        }
        left("sealed_content") shouldBe 0
        left("record_activity") shouldBe 0
    }

    @Test
    fun `the sweeps' policies only let them read`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        approvedFile(accountant, accountant(firm), client)
        statusChanged(firm, client, "leaving", "former")
        listOf("app.review_sweep", "app.retention_sweep").forEach { setting ->
            val (seen, changed) =
                inFirm(null) {
                    jdbc
                        .sql("select set_config(?, 'on', true)")
                        .param(setting)
                        .query(String::class.java)
                        .single()
                    val seen = jdbc.sql("select count(*) from aml_file").query(Int::class.java).single()
                    seen to jdbc.sql("update aml_file set data = data").update() + jdbc.sql("delete from aml_file").update()
                }
            (seen > 0) shouldBe true
            changed shouldBe 0
        }
        inFirm(null) { jdbc.sql("select count(*) from sealed_content").query(Int::class.java).single() } shouldBe 0
    }

    @Test
    fun `a file created for a client who is already former gets keepUntil from the moment it became former`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        statusChanged(firm, client, "client", "former", ENDED)
        val file = newFile(accountant, low, client)
        get("aml-files/${file.id}", accountant).body!!["data"]["keepUntil"].asText() shouldBe "2020-03-11"
        val active = newFile(accountant, low)
        get("aml-files/${active.id}", accountant).body!!["data"].has("keepUntil") shouldBe false
    }

    @Test
    fun `a replayed or older status event neither moves keepUntil nor changes the file`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        statusChanged(firm, client, "client", "former", ENDED)
        val file = newFile(accountant, low, client)
        val before = get("aml-files/${file.id}", accountant)
        statusChanged(firm, client, "client", "former", ENDED.plusSeconds(86_400L * 400))
        statusChanged(firm, client, "client", "former", ENDED.minusSeconds(86_400L * 400))
        val after = get("aml-files/${file.id}", accountant)
        after.version shouldBe before.version
        after.body!!["data"]["keepUntil"].asText() shouldBe "2020-03-11"
    }

    @Test
    fun `a client who returns to active loses keepUntil on the file made while former`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        statusChanged(firm, client, "client", "former", ENDED)
        val file = newFile(accountant, low, client)
        statusChanged(firm, client, "former", "client", ENDED.plusSeconds(86_400L * 30))
        get("aml-files/${file.id}", accountant).body!!["data"].has("keepUntil") shouldBe false
        newFile(accountant, low, someone()).let { get("aml-files/${it.id}", accountant).status shouldBe 200 }
    }

    @Test
    fun `the sweep deletes a file created for a former client once the period has passed`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        statusChanged(firm, client, "client", "former", ENDED)
        val file = newFile(accountant, low, client)
        while (retention.runOnce(BATCH) == BATCH) {
            // other tests' files may be past their retention as well
        }
        get("aml-files/${file.id}", accountant).status shouldBe 404
    }

    private companion object {
        const val BATCH = 50

        /** Long enough ago that keepUntil (2020-03-11, five years later) is past whatever day the tests run. */
        val ENDED: Instant = Instant.parse("2015-03-10T22:30:00Z")
    }
}
