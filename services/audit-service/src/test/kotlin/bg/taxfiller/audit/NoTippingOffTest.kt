package bg.taxfiller.audit

import bg.taxfiller.audit.model.IngestOutcome
import bg.taxfiller.audit.model.TaxpayerView
import bg.taxfiller.audit.model.TaxpayerVisibility
import bg.taxfiller.audit.service.DecisionIngestService
import bg.taxfiller.audit.service.DecisionRecordService
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.authz.Audience
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.DecisionContext
import bg.taxfiller.security.authz.DecisionInput
import bg.taxfiller.security.authz.DecisionMeta
import bg.taxfiller.security.authz.DecisionRecords
import bg.taxfiller.security.authz.Grant
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/**
 * V22, no tipping-off (ЗМИП чл. 80 `[verify]`): a firm's anti-money-laundering records never reach a taxpayer's "who saw
 * my data", whatever they name as subject or owner, and still reach the firm's own log.
 */
@SpringBootTest(properties = ["taxfiller.audit.nats.enabled=false", "taxfiller.audit.jobs.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class NoTippingOffTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var records: DecisionRecordService

    @Autowired lateinit var ingest: DecisionIngestService

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `a firm's AML records about me are left out of my view, by service, permission and type, and pages stay full`() {
        // a day of its own, far from AuditTrailTest's days, so no chain is shared
        clock.now = LocalDate.of(2031, 3, 2).atTime(12, 0).toInstant(ZoneOffset.UTC)
        val me = someone()
        val accountant = someone()
        val firm = someone()
        val shown = record(me, actor = accountant, time = "2026-11-29T08:00:00.000Z")
        val hidden =
            listOf(
                // a delegated token (sub = me) reaching an AML file
                record(me, actor = accountant, time = "2026-11-29T09:00:00.000Z")
                    .copy(service = "compliance-service", permission = "aml.read", resourceType = "aml_file", firmId = firm),
                // a record naming me as owner, by permission alone
                record(accountant, relationship = "member", time = "2026-11-29T09:10:00.000Z")
                    .copy(owner = me, permission = "aml.approve", resourceType = "client", firmId = firm),
                // by record type alone
                record(me, actor = accountant, time = "2026-11-29T09:20:00.000Z").copy(resourceType = "training_entry"),
                // by service alone
                record(me, actor = accountant, time = "2026-11-29T09:30:00.000Z")
                    .copy(service = "compliance-service", permission = "firm.read", resourceType = "record_kind"),
            )
        (hidden + shown).forEach { records.append(it) }

        mvc.get("/v1/audit/me?limit=1") { header("Authorization", "Bearer ${tokens.user(me)}") }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(1) }
            jsonPath("$.items[0].decisionId") { value(shown.decisionId) }
            jsonPath("$.nextCursor") { value(null as Any?) }
        }
        val bearer = "Bearer ${tokens.member(someone(), firm, listOf("partner"))}"
        mvc.get("/v1/audit/firm?limit=100") { header("Authorization", bearer) }.andExpect {
            status { isOk() }
            jsonPath("$.items[?(@.decisionId == '${hidden[0].decisionId}')].permission") { value("aml.read") }
            jsonPath("$.items[?(@.decisionId == '${hidden[1].decisionId}')].permission") { value("aml.approve") }
        }
    }

    @Test
    fun `an accountant's refused AML read under my grant, as the decision function records it, is not in my view`() {
        clock.now = LocalDate.of(2031, 3, 3).atTime(12, 0).toInstant(ZoneOffset.UTC)
        val me = someone()
        val subject = Subject.Person(me, actor = someone(), grant = Grant(someone(), setOf("documents:read"), setOf(2025), null))
        val file = Resource("aml_file", someone(), owner = null, firm = someone(), client = someone())
        val decision = CataloguePolicyDecider().decide(subject, Permission.AML_READ, file, DecisionContext(clock))
        val made =
            DecisionRecords.of(
                DecisionInput(subject, Permission.AML_READ, file, decision),
                DecisionMeta(UUID.randomUUID(), clock.now, "compliance-service"),
            )
        ingest.ingest(DecisionRecords.toJson(made).toByteArray()) shouldBe IngestOutcome.STORED
        mvc.get("/v1/audit/me") { header("Authorization", "Bearer ${tokens.user(me)}") }.andExpect {
            status { isOk() }
            jsonPath("$.items.length()") { value(0) }
        }
    }
}

/** The guard: every firm permission of the catalogue has a decided visibility to the taxpayer, and AML is hidden. */
class TaxpayerViewGuardTest {
    @Test
    fun `every firm permission is decided, and only those of the catalogue`() {
        val firm = Permission.entries.filter { it.audience == Audience.FIRM }.map { it.key }
        withClue("a firm permission was added or removed: decide its visibility in TaxpayerView (V22)") {
            TaxpayerView.FIRM_PERMISSIONS.keys shouldContainExactlyInAnyOrder firm
        }
    }

    @Test
    fun `the AML permissions, record types and service are hidden, other firm work is not`() {
        TaxpayerView.HIDDEN_PERMISSIONS shouldContainExactlyInAnyOrder listOf("aml.read", "aml.write", "aml.approve")
        TaxpayerView.FIRM_PERMISSIONS["job.read"] shouldBe TaxpayerVisibility.SHOWN
        TaxpayerView.shows("compliance-service", "firm.read", "record_kind") shouldBe false
        TaxpayerView.shows("filing-service", "aml.write", "client") shouldBe false
        TaxpayerView.shows("filing-service", "case.read", "aml_file") shouldBe false
        TaxpayerView.shows("filing-service", "case.read", "case") shouldBe true
    }
}
