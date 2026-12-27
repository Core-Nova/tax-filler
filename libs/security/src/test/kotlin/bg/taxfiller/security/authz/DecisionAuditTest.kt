package bg.taxfiller.security.authz

import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

class DecisionAuditTest {
    private val clock = Clock.fixed(Instant.parse("2026-11-29T10:00:00Z"), ZoneOffset.UTC)
    private val owner = Subject.Person(sub = "00000000-0000-4000-8000-0000000000a1", roles = setOf(CatalogueRole.TAX_USER))
    private val delegate = owner.copy(actor = "00000000-0000-4000-8000-0000000000b1")
    private val staff = Subject.Person(sub = "00000000-0000-4000-8000-0000000000c1", roles = setOf(CatalogueRole.SUPPORT))
    private val case = Resource("case", "00000000-0000-4000-8000-0000000000d1", owner.sub, 2025)
    private val ownerAllow = Decision.Allow(RelationshipKind.OWNER, "owner")

    private class Counting : DecisionMetrics {
        var recorded = 0
        var sampledOut = 0
        var lost = 0

        override fun recorded() {
            recorded++
        }

        override fun sampledOut() {
            sampledOut++
        }

        override fun lost() {
            lost++
        }
    }

    private class Fixed(
        private val value: Double,
    ) : AuditRandomness {
        override fun draw(): Double = value

        override fun newId(): UUID = UUID.fromString("10000000-0000-4000-8000-000000000001")
    }

    private fun audit(
        recorder: DecisionRecorder,
        metrics: DecisionMetrics,
        draw: Double = 0.5,
    ) = DecisionAudit(recorder, "filing-service", DecisionSampling(), metrics, clock, Fixed(draw))

    @Test
    fun `an owner's own read is sampled out and counted, nothing is written`() {
        val written = mutableListOf<DecisionRecord>()
        val metrics = Counting()
        audit({ written += it }, metrics).audit(DecisionInput(owner, Permission.CASE_READ, case, ownerAllow)) shouldBe
            AuditOutcome.SAMPLED_OUT
        written.shouldBeEmpty()
        metrics.sampledOut shouldBe 1
    }

    @Test
    fun `a delegate's read is written with the request id and counted`() {
        val written = mutableListOf<DecisionRecord>()
        val metrics = Counting()
        val outcome =
            audit({ written += it }, metrics).audit(
                DecisionInput(delegate, Permission.CASE_READ, case, Decision.Allow(RelationshipKind.DELEGATE, "delegate")),
                RequestTrace("req-12345678"),
            )
        outcome shouldBe AuditOutcome.RECORDED
        written shouldHaveSize 1
        written[0].requestId shouldBe "req-12345678"
        written[0].time shouldBe "2026-11-29T10:00:00.000Z"
        written[0].actor shouldBe delegate.actor
        metrics.recorded shouldBe 1
    }

    @Test
    fun `a lost record refuses staff and delegates but lets an owner through`() {
        val failing = DecisionRecorder { error("outbox down") }
        val metrics = Counting()
        val audit = audit(failing, metrics)
        audit.audit(DecisionInput(owner, Permission.CASE_WRITE, case, ownerAllow)) shouldBe AuditOutcome.LOST
        audit.audit(DecisionInput(delegate, Permission.CASE_READ, case, Decision.Allow(RelationshipKind.DELEGATE, "delegate"))) shouldBe
            AuditOutcome.UNAVAILABLE
        audit.audit(DecisionInput(staff, Permission.CASE_READ, case, Decision.Deny(DenyReason.BREAK_GLASS_REQUIRED))) shouldBe
            AuditOutcome.UNAVAILABLE
        audit.audit(
            DecisionInput(
                Subject.Service("filing-service"),
                Permission.CASE_READ,
                case,
                Decision.Allow(RelationshipKind.SERVICE, "filing-service"),
            ),
        ) shouldBe
            AuditOutcome.LOST
        metrics.lost shouldBe 4
    }

    @Test
    fun `a lost record refuses a custodian's allow like a delegate's (AC01)`() {
        val failing = DecisionRecorder { error("outbox down") }
        val metrics = Counting()
        val custodian = delegate.copy(sub = "00000000-0000-4000-8000-0000000000e1", ws = "00000000-0000-4000-8000-0000000000f1")
        val managed = case.copy(owner = custodian.sub, workspace = custodian.ws)
        audit(failing, metrics).audit(
            DecisionInput(custodian, Permission.CASE_READ, managed, Decision.Allow(RelationshipKind.CUSTODIAN, "custodian")),
        ) shouldBe AuditOutcome.UNAVAILABLE
        metrics.lost shouldBe 1
    }

    @Test
    fun `without a recorder every record is lost`() {
        val audit = DecisionAudit(DecisionRecorder.UNAVAILABLE, "tax-engine", clock = clock)
        audit.audit(
            DecisionInput(
                staff,
                Permission.ADMIN_USERS_READ,
                Resource("platform", "-", null),
                Decision.Allow(RelationshipKind.STAFF, "SUPPORT"),
            ),
        ) shouldBe
            AuditOutcome.UNAVAILABLE
    }

    @Test
    fun `reads are the permissions with a read segment`() {
        Permission.entries
            .filter { DecisionSampling.isRead(it.key) }
            .map { it.key }
            .toSet() shouldBe
            setOf(
                "case.read",
                "document.read",
                "account.contact.read",
                "grant.read.own",
                "audit.read.own",
                "admin.users.read",
                "usage.read",
                "audit.read.all",
                "firm.read",
                "audit.read.firm",
                "client.read",
                "client.restricted.read",
                "client.special.read",
                "job.read",
                "invoice.read",
                "aml.read",
                "accounting.read",
                "accounting.payroll.read",
                "mail.read",
                "report.read",
                "portal.read",
                "jurisdiction.pack.read",
                "workspace.read",
                "slots.read",
                "admin.templates.read",
            )
    }

    @Test
    fun `the JSON escapes quotes and control characters`() {
        val record =
            DecisionRecords.of(
                DecisionInput(owner, Permission.CASE_READ, case, ownerAllow),
                DecisionMeta(UUID.randomUUID(), clock.instant(), "svc", requestId = "a\"b\\c\n"),
            )
        DecisionRecords.toJson(record) shouldContain "\"requestId\":\"a\\\"b\\\\c\\u000a\""
    }
}
