package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.entity.TrainingEntryRow
import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.NewTrainingEntry
import bg.taxfiller.compliance.model.RecordQuery
import bg.taxfiller.compliance.model.TrainingEntry
import bg.taxfiller.compliance.model.TrainingFilter
import bg.taxfiller.compliance.model.TrainingLog
import bg.taxfiller.compliance.model.TrainingPageView
import bg.taxfiller.compliance.model.ValidationFailedException
import bg.taxfiller.compliance.repository.TrainingLogStore
import bg.taxfiller.records.ActivityLog
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.IdempotencyStore
import bg.taxfiller.records.RecordRef
import bg.taxfiller.records.StoredAnswer
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.LocalDate
import java.util.Base64
import java.util.UUID

/** Where the training log lives: its rows, the `Idempotency-Key` store and the history lines. */
data class TrainingLogPorts(
    val entries: TrainingLogStore,
    val idempotency: IdempotencyStore,
    val activity: ActivityLog,
)

/** A new entry with its `Idempotency-Key` and the request body as sent (for the key's hash). */
data class TrainingCommand(
    val key: UUID,
    val requestBody: String,
    val entry: NewTrainingEntry,
)

/**
 * The staff AML training log: who took which training when. Entries are listed newest training first (by member or
 * calendar year), logged once per `Idempotency-Key` (a retry answers the entry the first request made), never edited,
 * and deleted by a partner (`aml.approve`, decided before the handler). A training cannot lie in the future. Each
 * entry gets a history line on create and delete (type `training_entry`), naming no field values.
 */
class TrainingLogService(
    private val ports: TrainingLogPorts,
    private val transactions: FirmTransactions,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    fun list(
        caller: Caller,
        filter: TrainingFilter,
        page: RecordQuery,
    ): TrainingPageView {
        if (page.limit !in 1..RecordQuery.MAX_LIMIT) throw ValidationFailedException(LIMIT, "out_of_range")
        val year = filter.year
        if (year != null && year !in TrainingLog.MIN_YEAR..TrainingLog.MAX_YEAR) throw ValidationFailedException(YEAR, "out_of_range")
        val offset = offsetOf(page.cursor)
        return transactions.inFirm(caller.firmId) {
            val rows = ports.entries.page(caller.firmId, filter, offset, page.limit)
            val next = if (rows.size > page.limit) cursorOf(offset + page.limit) else null
            TrainingPageView(rows.take(page.limit).map(::toModel), next)
        }
    }

    fun create(
        caller: Caller,
        command: TrainingCommand,
    ): TrainingEntry {
        val today = LocalDate.ofInstant(clock.instant(), AmlFileRules.ZONE)
        if (command.entry.trainedOn.isAfter(today)) throw ValidationFailedException(TRAINED_ON, "in_future")
        return transactions.inFirm(caller.firmId) {
            val previous = ports.idempotency.previous(caller.firmId, command.key, command.requestBody)
            if (previous != null) {
                val id = UUID.fromString(json.readTree(previous.body).path(ID).asText())
                ports.entries.find(caller.firmId, id)?.let(::toModel) ?: throw NotFoundException()
            } else {
                val row = insert(caller, command.entry)
                ports.idempotency.remember(
                    caller.firmId,
                    command.key,
                    command.requestBody,
                    StoredAnswer(CREATED, json.writeValueAsString(mapOf(ID to row.id))),
                )
                toModel(row)
            }
        }
    }

    fun delete(
        caller: Caller,
        id: UUID,
    ) {
        transactions.inFirm(caller.firmId) {
            ports.entries.find(caller.firmId, id) ?: throw NotFoundException()
            ports.entries.delete(caller.firmId, id)
            ports.activity.add(
                RecordRef(caller.firmId, TrainingLog.TYPE, id),
                HistoryLine(clock.instant(), caller.actorId, HistoryKind.DELETED),
            )
        }
    }

    /** The entry of a `/{id}` route in [firmId] (the check before the handler), or null. */
    fun find(
        firmId: UUID,
        id: UUID,
    ): TrainingEntry? = transactions.inFirm(firmId) { ports.entries.find(firmId, id)?.let(::toModel) }

    private fun insert(
        caller: Caller,
        entry: NewTrainingEntry,
    ): TrainingEntryRow {
        val now = clock.instant()
        val row =
            TrainingEntryRow(
                UUID.randomUUID(),
                caller.firmId,
                entry.memberId,
                entry.trainedOn,
                entry.topic.trim(),
                entry.hours,
                entry.provider?.trim()?.takeIf { it.isNotEmpty() },
                caller.sub,
                now,
            )
        ports.entries.insert(row)
        ports.activity.add(RecordRef(caller.firmId, TrainingLog.TYPE, row.id), HistoryLine(now, caller.actorId, HistoryKind.CREATED))
        return row
    }

    private fun toModel(row: TrainingEntryRow): TrainingEntry =
        TrainingEntry(row.id, row.firmId, row.memberId, row.trainedOn, row.topic, row.hours, row.provider, row.createdBy, row.createdAt)

    private fun offsetOf(cursor: String?): Int {
        if (cursor == null) return 0
        val decoded = runCatching { String(Base64.getUrlDecoder().decode(cursor)) }.getOrNull()
        return decoded
            ?.takeIf { it.startsWith(CURSOR_PREFIX) }
            ?.removePrefix(CURSOR_PREFIX)
            ?.toIntOrNull()
            ?.takeIf { it >= 0 }
            ?: throw ValidationFailedException(CURSOR, "invalid")
    }

    private fun cursorOf(offset: Int): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString("$CURSOR_PREFIX$offset".toByteArray())

    private companion object {
        const val CREATED = 201
        const val ID = "id"
        const val LIMIT = "limit"
        const val YEAR = "year"
        const val CURSOR = "cursor"
        const val TRAINED_ON = "trainedOn"
        const val CURSOR_PREFIX = "o:"
    }
}
