package bg.taxfiller.__package__.service

import bg.taxfiller.__package__.mapper.NoteEntityMapper
import bg.taxfiller.__package__.model.FeatureFlags
import bg.taxfiller.__package__.model.Note
import bg.taxfiller.__package__.repository.NoteRepository
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.web.NotFoundException
import java.time.Clock
import java.util.UUID

/**
 * The example use case: a person lists, adds and counts their own notes. Access was decided before the call (the
 * controller's `@Requires`); the owner is always the token `sub`, never a value from the request body.
 */
class NoteService(
    private val notes: NoteRepository,
    private val mapper: NoteEntityMapper,
    private val flags: FeatureFlags,
    private val transactions: TransactionRunner,
    private val clock: Clock,
) {
    fun list(ownerId: String): List<Note> = transactions.inTransaction { notes.listByOwner(ownerId, PAGE_SIZE).map { mapper.toModel(it) } }

    fun create(
        ownerId: String,
        label: String,
    ): Note {
        val note = Note(UUID.randomUUID(), ownerId, label.trim(), clock.instant())
        transactions.inTransaction { notes.insert(mapper.toEntity(note)) }
        return note
    }

    /** Behind the flag `__snake__.note_count`: off, the endpoint does not exist (404). */
    fun count(ownerId: String): Long {
        if (!flags.enabled(FeatureFlags.NOTE_COUNT, ownerId)) throw NotFoundException()
        return transactions.inTransaction { notes.countByOwner(ownerId) }
    }

    private companion object {
        const val PAGE_SIZE = 50
    }
}
