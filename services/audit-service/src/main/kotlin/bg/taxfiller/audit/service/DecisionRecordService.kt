package bg.taxfiller.audit.service

import bg.taxfiller.audit.mapper.DecisionEntityMapper
import bg.taxfiller.audit.model.ChainLink
import bg.taxfiller.audit.model.IngestOutcome
import bg.taxfiller.audit.repository.DecisionAppender
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.authz.DecisionRecord
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/**
 * Appends decision records to the trail. Each record joins the chain of its day of receipt (UTC); the day's advisory
 * lock is held for the whole transaction, so the consumer, a second replica and the service's own decisions never
 * take the same `seq`. Idempotent on the decision id. The consumer acknowledges a message only after this returns.
 */
class DecisionRecordService(
    private val appender: DecisionAppender,
    private val mapper: DecisionEntityMapper,
    private val transactions: TransactionRunner,
    private val clock: Clock,
) {
    fun append(record: DecisionRecord): IngestOutcome = transactions.inTransaction { appendLocked(record, clock.instant()) }

    private fun appendLocked(
        record: DecisionRecord,
        receivedAt: Instant,
    ): IngestOutcome {
        val day = LocalDate.ofInstant(receivedAt, ZoneOffset.UTC)
        appender.lockDay(day)
        if (appender.exists(UUID.fromString(record.decisionId))) return IngestOutcome.DUPLICATE
        val head = appender.head(day)
        val prevHash = head?.hash ?: HashChain.GENESIS
        val link = ChainLink(receivedAt, day, (head?.seq ?: 0L) + 1, prevHash, HashChain.hash(prevHash, record))
        return if (appender.insert(mapper.toEntity(record, link))) IngestOutcome.STORED else IngestOutcome.DUPLICATE
    }
}
