package bg.taxfiller.conversation

import bg.taxfiller.conversation.repository.ConversationErasure
import bg.taxfiller.records.erasure.ErasureBeans
import bg.taxfiller.records.erasure.ErasureCoverage
import bg.taxfiller.records.erasure.ErasureScenario
import bg.taxfiller.records.erasure.FirmErasureListener
import bg.taxfiller.records.erasure.ScopeErasureService
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired

/**
 * V48 (ADR 0007): the deletion of a firm and of a client group over the whole schema. A table added later fails the first
 * test until [ConversationErasure] says what happens to it and its migration guards it.
 */
class FirmErasureTest : ConversationTestBase() {
    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    private val coverage by lazy { ErasureCoverage(jdbc, tx, ConversationErasure.PLAN, SEEDS) }
    private val scenario by lazy { ErasureScenario(coverage, ErasureBeans(listener, erasure, jdbc, json)) }

    @Test
    fun `every table has a rule, and every table of a firm refuses rows of a deleted one`() {
        coverage.problems() shouldBe emptyList()
    }

    @Test
    fun `the deletion of a client group empties every table of it and nothing else, and nothing comes back`() {
        scenario.clientGroup() shouldBe emptyList()
    }

    @Test
    fun `the deletion of a firm empties every table of it and nothing else, and nothing comes back`() {
        scenario.firm() shouldBe emptyList()
    }

    private companion object {
        /** What the real schema wants of a row beyond its types, and the links that are no foreign keys. Made-up values. */
        val SEEDS =
            mapOf(
                "record_activity.record_id" to "{thread.id}",
                "record_activity.kind" to "'created'",
                "mailbox.status" to "'live'",
                "triage_item.status" to "'new'",
                "thread.status" to "'open'",
                "message.status" to "'read'",
                "message.client_id" to "null::uuid",
                "message.data" to "jsonb_build_object('threadId', {thread.id}::text)",
                "mail.status" to "'draft'",
                "template.status" to "'live'",
                "sealed_content.record_id" to "{message.id}",
                "inbound_message.thread_id" to "{thread.id}",
                "comment.record_ref" to "'work:job:' || gen_random_uuid()",
                "feedback.kind" to "'job'",
                "absence_notice.thread_id" to "{thread.id}",
                "reply_token.thread_id" to "{thread.id}",
                "mail_header.thread_id" to "{thread.id}",
                "mail_header.direction" to "'in'",
                "thread_member_read.thread_id" to "{thread.id}",
                "outbound_message.mail_id" to "{mail.id}",
                "delivery_event.mail_id" to "{mail.id}",
                "delivery_event.type" to "'delivered'",
                "mail_send_claim.mail_id" to "{mail.id}",
                "mail_send_claim.state" to "'claimed'",
                "mail_send_claim.from_status" to "'draft'",
                "firm_mail_settings.local_part" to "'firm-' || left(md5(random()::text), 12)",
                "firm_mail_settings.display_name" to "'Seed firm'",
                "projection_time.key" to "{client}",
                "outbox_event.created_at" to "timestamptz '2020-01-02 08:00+00'",
                "outbox_event.payload" to "jsonb_build_object('firmId', {firm}, 'clientId', {client})",
            )
    }
}
