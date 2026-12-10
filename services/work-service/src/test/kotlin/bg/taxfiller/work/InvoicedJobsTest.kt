package bg.taxfiller.work

import bg.taxfiller.messaging.BillingEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmInvoiceEvent
import bg.taxfiller.work.event.BillingEventsListener
import com.fasterxml.jackson.databind.node.ObjectNode
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.UUID

/** billing-service's issued invoice moves the filed jobs it bills to `invoiced` (AX10), once, and nothing else. */
class InvoicedJobsTest : WorkTestBase() {
    @Autowired lateinit var billing: BillingEventsListener

    /** A job of [firm] taken to `filed` by a preparer and a reviewer. */
    private fun filedJob(firm: String): Answer {
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        var job = newJob(preparer, extra = mapOf("preparerId" to preparer.sub))
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "in_progress").also { it.status shouldBe 200 }
        job = move("jobs/${job.id}", preparer, job.ifMatch(), "review", mapOf("reviewerId" to reviewer.sub)).also { it.status shouldBe 200 }
        job = move("jobs/${job.id}", reviewer, job.ifMatch(), "ready_to_file").also { it.status shouldBe 200 }
        val input = mapOf("nraNumber" to "N-1", "filedAt" to "2026-12-10T09:30:00Z")
        return move("jobs/${job.id}", reviewer, job.ifMatch(), "filed", input).also { it.status shouldBe 200 }
    }

    private fun issued(
        firm: String,
        vararg jobs: String,
    ) = FirmInvoiceEvent(
        UUID.randomUUID(),
        Instant.now(),
        UUID.fromString(firm),
        someone(),
        UUID.randomUUID(),
        UUID.randomUUID(),
        jobIds = jobs.map { UUID.fromString(it) },
    )

    private fun deliver(event: FirmInvoiceEvent) =
        billing.onInvoiceIssued(Event(BillingEvents.FIRM_INVOICE_ISSUED, json.writeValueAsBytes(event), event.eventId.toString(), 1))

    @Test
    fun `an issued invoice moves the filed jobs it bills to invoiced, once, by the system`() {
        val firm = newFirm()
        val partner = partner(firm)
        val filed = filedJob(firm)
        val open = newJob(partner)
        val event = issued(firm, filed.id, open.id, someone())
        deliver(event)
        deliver(event)
        val invoiced = get("jobs/${filed.id}", partner)
        invoiced.body!!["status"]["key"].asText() shouldBe "invoiced"
        invoiced.version shouldBe filed.version + 1
        invoiced.body!!["lock"]["reason"].asText() shouldBe "job_filed"
        invoiced.body!!["actions"].size() shouldBe 0
        get("jobs/${filed.id}/history", partner).body!!["items"][0]["actorId"].asText() shouldBe "system"
        get("jobs/${open.id}", partner).body!!["status"]["key"].asText() shouldBe "waiting"
        outboxWhere("work.job.status_changed.v1", "jobId", filed.id).last()["to"].asText() shouldBe "invoiced"
        move("jobs/${open.id}", partner, open.ifMatch(), "invoiced").code shouldBe "transition_not_allowed"
    }

    @Test
    fun `another firm's event changes nothing, and a newer payload with unknown fields is read`() {
        val firm = newFirm()
        val filed = filedJob(firm)
        deliver(issued(newFirm(), filed.id))
        get("jobs/${filed.id}", partner(firm)).body!!["status"]["key"].asText() shouldBe "filed"
        val newer = json.valueToTree<ObjectNode>(issued(firm, filed.id))
        newer.put("schemaVersion", 2).put("somethingNew", "x")
        billing.onInvoiceIssued(Event(BillingEvents.FIRM_INVOICE_ISSUED, json.writeValueAsBytes(newer), someone(), 1))
        get("jobs/${filed.id}", partner(firm)).body!!["status"]["key"].asText() shouldBe "invoiced"
    }
}
