package bg.taxfiller.compliance

import bg.taxfiller.common.ErasedScope
import bg.taxfiller.compliance.repository.ComplianceErasure
import bg.taxfiller.compliance.service.IdExpiryService
import bg.taxfiller.compliance.service.RetentionService
import bg.taxfiller.compliance.service.ReviewReminderService
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmClientDeleted
import bg.taxfiller.messaging.FirmDeleted
import bg.taxfiller.messaging.FirmErasureAnswered
import bg.taxfiller.messaging.FirmErasureCompleted
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.records.erasure.ErasureBeans
import bg.taxfiller.records.erasure.ErasureCoverage
import bg.taxfiller.records.erasure.ErasureParts
import bg.taxfiller.records.erasure.ErasurePolicy
import bg.taxfiller.records.erasure.ErasureScenario
import bg.taxfiller.records.erasure.FirmErasureListener
import bg.taxfiller.records.erasure.ScopeErasureService
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * V48 (ADR 0007): the deletion of a firm and of a client group over the whole schema, and what becomes of the
 * anti-money-laundering files. A table added later fails the first test until [ComplianceErasure] has a rule for it.
 */
class FirmErasureTest : ComplianceTestBase() {
    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    @Autowired lateinit var parts: ErasureParts

    @Autowired lateinit var clock: Clock

    @Autowired lateinit var retention: RetentionService

    @Autowired lateinit var reminders: ReviewReminderService

    @Autowired lateinit var idExpiry: IdExpiryService

    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val today: LocalDate get() = LocalDate.ofInstant(clock.instant(), ZoneId.of("Europe/Sofia"))

    private val coverage by lazy { ErasureCoverage(jdbc, tx, ComplianceErasure.PLAN, SEEDS) }

    /** The plan alone, without asking whether something stands against it (that has its own tests below). */
    private val scenario by lazy {
        val service = ScopeErasureService("compliance-service", ComplianceErasure.PLAN, ErasurePolicy.NOTHING_AGAINST, parts)
        ErasureScenario(coverage, ErasureBeans(FirmErasureListener(service, json), service, jdbc, json))
    }

    private fun approvedFile(
        firm: String,
        clientId: String = someone(),
    ): Answer {
        val preparer = accountant(firm)
        val file = newFile(preparer, low, clientId)
        val submitted = move("aml-files/${file.id}", preparer, completeChecks(file, preparer).ifMatch(), "submitted")
        return move("aml-files/${file.id}", accountant(firm), submitted.ifMatch(), "approved").also { it.status shouldBe 200 }
    }

    private fun setData(
        firm: String,
        file: Answer,
        field: String,
        value: String,
    ) = inFirm(firm) {
        jdbc
            .sql("update aml_file set data = jsonb_set(data, cast(? as text[]), cast(? as jsonb)) where id = cast(? as uuid)")
            .params("{$field}", value, file.id)
            .update()
    }

    private fun data(
        firm: String,
        file: Answer,
    ) = inFirm(firm) {
        jdbc
            .sql("select data::text from aml_file where id = cast(? as uuid)")
            .param(file.id)
            .query(String::class.java)
            .optional()
            .map(json::readTree)
            .orElse(json.nullNode())
    }

    private fun announceFirm(firm: String): UUID {
        val request = UUID.randomUUID()
        val payload = FirmDeleted(UUID.randomUUID(), clock.instant(), UUID.fromString(firm), request, 1)
        listener.onEvent(Event(FirmErasureEvents.FIRM_DELETED, json.writeValueAsBytes(payload), someone(), 1))
        while (erasure.runDue()) Unit
        return request
    }

    private fun announceClient(
        firm: String,
        client: String,
    ): UUID {
        val request = UUID.randomUUID()
        val payload = FirmClientDeleted(UUID.randomUUID(), clock.instant(), UUID.fromString(firm), request, UUID.fromString(client), 1)
        listener.onEvent(Event(FirmErasureEvents.CLIENT_DELETED, json.writeValueAsBytes(payload), someone(), 1))
        while (erasure.runDue()) Unit
        return request
    }

    private fun <T> sent(
        subject: String,
        request: UUID,
        type: Class<T>,
    ): List<T> =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload ->> 'requestId' = ? order by created_at, ctid")
            .params(subject, request.toString())
            .query(String::class.java)
            .list()
            .map { json.readValue(it, type) }

    private fun refusals(request: UUID) = sent(FirmErasureEvents.ANSWERED, request, FirmErasureAnswered::class.java).map { it.reasons }

    private fun confirmations(request: UUID) = sent(FirmErasureEvents.COMPLETED, request, FirmErasureCompleted::class.java)

    @Test
    fun `every table has a rule, and every table of a firm refuses rows of a deleted one`() {
        // sealed_content is guarded against new rows only: its keys go on being rotated while the files are kept
        coverage.problems() shouldBe emptyList()
    }

    @Test
    fun `the deletion of a client group empties every table of it and nothing else, and nothing comes back`() {
        scenario.clientGroup() shouldBe emptyList()
    }

    @Test
    fun `the deletion of a firm leaves its anti-money-laundering files and nothing else`() {
        scenario.firm() shouldBe listOf("still holds the firm: [record_activity]")
    }

    @Test
    fun `a client group with a file does not go, held or not, and one without does`() {
        val firm = newFirm()
        val client = someone()
        val file = approvedFile(firm, client)
        refusals(announceClient(firm, client)) shouldBe listOf(listOf("aml_retention_running"))
        setData(firm, file, "hold", """{"reason":"authority_request"}""")
        refusals(announceClient(firm, client)) shouldBe listOf(listOf("legal_hold"))
        data(firm, file).isNull shouldBe false

        confirmations(announceClient(firm, someone())).single().kept shouldBe emptyList()
    }

    @Test
    fun `a held file keeps the firm`() {
        val firm = newFirm()
        val file = approvedFile(firm)
        setData(firm, file, "hold", """{"reason":"authority_request"}""")
        val request = announceFirm(firm)
        refusals(request) shouldBe listOf(listOf("legal_hold"))
        confirmations(request) shouldBe emptyList()
        data(firm, file)["keepUntil"] shouldBe null
    }

    @Test
    fun `the files of a deleted firm get an end, are left alone by the other sweeps and go when it has come`() {
        val firm = newFirm()
        val over = approvedFile(firm)
        val running = approvedFile(firm)
        setData(firm, over, "keepUntil", "\"${today.minusDays(1)}\"")
        setData(firm, running, "nextReview", "\"$today\"")
        val request = announceFirm(firm)

        val until = today.plusYears(5)
        LocalDate.parse(data(firm, running)["keepUntil"].asText()) shouldBe until
        data(firm, over)["keepUntil"].asText() shouldBe today.minusDays(1).toString()
        confirmations(request).single().kept.map { it.reason to it.count } shouldBe listOf("aml_retention" to 2L)
        confirmations(request)
            .single()
            .kept
            .single()
            .until shouldBe until.plusDays(1)

        while (reminders.runOnce(BATCH) == BATCH) Unit
        idExpiry.runOnce(BATCH)
        data(firm, running)["nextReview"].asText() shouldBe today.toString()
        ErasedScope.causes(shouldThrow<Exception> { setData(firm, running, "nextReview", "\"$today\"") }) shouldBe true

        while (retention.runOnce(BATCH) == BATCH) Unit
        data(firm, over).isNull shouldBe true
        data(firm, running).isNull shouldBe false
        outboxWhere(ComplianceEvents.AML_CLEARANCE_ENDED, "amlFileId", over.id).size shouldBe 1
    }

    private companion object {
        const val BATCH = 200

        /** What the real schema wants of a row beyond its types, and the links that are no foreign keys. Made-up values. */
        val SEEDS =
            mapOf(
                "record_activity.record_id" to "{aml_file.id}",
                "record_activity.kind" to "'created'",
                "aml_file.status" to "'approved'",
                "aml_file.data" to "jsonb_build_object('keepUntil', '2099-01-01')",
                "sealed_content.record_id" to "{aml_file.id}",
                "aml_round.aml_file_id" to "{aml_file.id}",
                "aml_review_reminder.aml_file_id" to "{aml_file.id}",
                "aml_id_alert.aml_file_id" to "{aml_file.id}",
                "aml_id_alert.threshold" to "'30'",
                "projection_time.key" to "{client}",
                "outbox_event.payload" to "jsonb_build_object('firmId', {firm}, 'clientId', {client})",
                "outbox_event.created_at" to "timestamptz '2020-01-02 08:00+00'",
            )
    }
}
