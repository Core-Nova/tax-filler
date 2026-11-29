package bg.taxfiller.messaging

import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DecisionInput
import bg.taxfiller.security.authz.DecisionMeta
import bg.taxfiller.security.authz.DecisionRecords
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.RelationshipKind
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class OutboxDecisionRecorderTest {
    private val delegate = Subject.Person(sub = "00000000-0000-4000-8000-0000000000a1", actor = "00000000-0000-4000-8000-0000000000b1")
    private val case = Resource("case", "00000000-0000-4000-8000-0000000000d1", delegate.sub, 2025)
    private val time = Instant.parse("2026-11-29T10:00:00Z")

    private class Rows : OutboxWriter {
        val added = mutableListOf<Triple<UUID, String, String>>()
        var failing = false

        override fun add(
            id: UUID,
            subject: String,
            payloadJson: String,
            createdAt: Instant,
        ) {
            if (failing) error("database away")
            added += Triple(id, subject, payloadJson)
        }
    }

    private class CountingTx : TransactionRunner {
        var started = 0

        override fun <T> inTransaction(block: () -> T): T {
            started++
            return block()
        }
    }

    private fun record(decision: Decision) =
        DecisionRecords.of(
            DecisionInput(delegate, Permission.CASE_READ, case, decision),
            DecisionMeta(UUID.randomUUID(), time, "filing-service"),
        )

    @Test
    fun `an allow joins the caller's transaction, with the decision id as the row id`() {
        val rows = Rows()
        val tx = CountingTx()
        val record = record(Decision.Allow(RelationshipKind.DELEGATE, "delegate"))
        OutboxDecisionRecorder(rows, tx).record(record)
        tx.started shouldBe 0
        rows.added.map { it.first.toString() to it.second } shouldContainExactly listOf(record.decisionId to AuditEvents.DECISION)
        rows.added[0].third shouldContain "\"result\":\"allow\""
    }

    @Test
    fun `a deny is written in a transaction of its own`() {
        val rows = Rows()
        val tx = CountingTx()
        OutboxDecisionRecorder(rows, tx).record(record(Decision.Deny(DenyReason.GRANT_YEAR_MISMATCH)))
        tx.started shouldBe 1
        rows.added[0].third shouldContain "\"reason\":\"grant_year_mismatch\""
    }

    @Test
    fun `a row that cannot be written is an exception for the caller to judge`() {
        val rows = Rows().apply { failing = true }
        shouldThrow<IllegalStateException> {
            OutboxDecisionRecorder(rows, CountingTx()).record(record(Decision.Allow(RelationshipKind.DELEGATE, "delegate")))
        }
    }
}
