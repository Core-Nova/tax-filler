package bg.taxfiller.__package__.repository

import bg.taxfiller.__package__.entity.NoteEntity

/** One person's notes. Every call runs inside the caller's transaction, which it binds to [ownerId] for row-level security. */
interface NoteRepository {
    fun insert(note: NoteEntity)

    fun listByOwner(
        ownerId: String,
        limit: Int,
    ): List<NoteEntity>

    fun countByOwner(ownerId: String): Long
}
