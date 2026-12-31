package bg.taxfiller.practice

import bg.taxfiller.practice.repository.PracticeErasure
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
 * test until [PracticeErasure] says what happens to it and its migration guards it.
 */
class FirmErasureTest : PracticeTestBase() {
    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    private val coverage by lazy { ErasureCoverage(jdbc, tx, PracticeErasure.PLAN, SEEDS) }
    private val scenario by lazy { ErasureScenario(coverage, ErasureBeans(listener, erasure, jdbc, json), sameIdElsewhere = false) }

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
                "record_activity.record_id" to "{client_group.id}",
                "record_activity.kind" to "'created'",
                "client_group.id" to "{client}",
                "client_group.status" to "'former'",
                "client_group.updated_at" to "timestamptz '2000-01-02 08:00+00'",
                "client_group.client_id" to "{client}",
                "entity.status" to "'active'",
                "contact.status" to "'active'",
                "fact.status" to "'pinned'",
                "assignment.status" to "'active'",
                "service.id" to "{client}",
                "service.status" to "'live'",
                "engagement.status" to "'ended'",
                "proposal.status" to "'signed'",
                "signature_event.outcome" to "'signed'",
                "poa.status" to "'signed'",
                "kep.status" to "'valid'",
                "intake_form.status" to "'draft'",
                "client_portal_access.status" to "'removed'",
                "lead.status" to "'won'",
                "lead.data" to "jsonb_build_object('clientId', {client})",
                "lead.client_id" to "gen_random_uuid()",
                "related_person.status" to "'active'",
                "authority_alert.record_type" to "'poa'",
                "authority_alert.record_id" to "{poa.id}",
                "authority_alert.threshold" to "'30'",
                "proposal_acceptance.consent" to "true",
                "proposal_acceptance.content_hash" to "repeat('a', 64)",
                "proposal_fee_letter.status" to "'draft'",
                "firm_public_page.slug" to "'page-' || left(md5(random()::text), 12)",
                "self_signup.status" to "'joined'",
                "contact_consent.contact_id" to "{contact.id}",
                "contact_consent.text_version" to "'v1'",
                "contact_consent.purpose" to "'firm_news'",
                "contact_consent.decision" to "'given'",
                "poa_acceptance.consent" to "true",
                "poa_acceptance.content_hash" to "repeat('a', 64)",
                "poa_approval.text_version" to "'v1'",
                "consumer_information.version" to "'v1'",
                "poa_approval.content_hash" to "repeat('a', 64)",
                "poa_approval.facts_hash" to "repeat('b', 64)",
                "consumer_information.content_hash" to "repeat('a', 64)",
                "consumer_contract.starts_at" to "timestamptz '2020-02-02 08:00+00'",
                "consumer_contract.information_id" to "{consumer_information.id}",
                "consumer_contract.proposal_id" to "{proposal.id}",
                "firm_branding.display_name" to "'Seed firm'",
                "projection_time.key" to "{client}",
                "outbox_event.payload" to "jsonb_build_object('firmId', {firm}, 'clientId', {client})",
                "outbox_event.created_at" to "timestamptz '2020-01-02 08:00+00'",
            )
    }
}
