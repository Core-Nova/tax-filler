package bg.taxfiller.admin.service

import bg.taxfiller.admin.entity.FlagHistoryEntity
import bg.taxfiller.admin.entity.FlagValueEntity
import bg.taxfiller.admin.mapper.FlagEntityMapper
import bg.taxfiller.admin.model.RecordedChange
import bg.taxfiller.admin.repository.FlagHistoryWriter
import bg.taxfiller.admin.repository.FlagValueReader
import bg.taxfiller.admin.repository.FlagValueWriter
import bg.taxfiller.flags.model.FlagRule
import org.springframework.transaction.annotation.Transactional
import java.time.Clock

/**
 * Stores an override and its history row in one transaction, so there is never a value without a
 * history entry. Publishing the event is not part of it: that happens after the commit.
 */
@Transactional
class FlagChangeRecorder(
    private val reader: FlagValueReader,
    private val writer: FlagValueWriter,
    private val history: FlagHistoryWriter,
    private val mapper: FlagEntityMapper,
    private val clock: Clock,
) {
    fun record(
        change: PendingChange,
        rule: FlagRule,
    ): RecordedChange {
        val now = clock.instant()
        val old = reader.find(change.flagKey, change.environment)
        val json = mapper.toJson(rule)
        writer.upsert(FlagValueEntity(change.flagKey, change.environment, json, change.actor, now))
        val revision =
            history.append(FlagHistoryEntity(0, change.flagKey, change.environment, change.actor, now, old?.rule, json))
        return RecordedChange(revision)
    }
}

/** Which flag, where and by whom; [actor] is the token's `act` when present, else `sub`. */
data class PendingChange(
    val flagKey: String,
    val environment: String,
    val actor: String,
)
