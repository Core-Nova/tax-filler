package bg.taxfiller.__package__.mapper

import bg.taxfiller.__package__.dto.NoteDto
import bg.taxfiller.__package__.dto.NoteListDto
import bg.taxfiller.__package__.entity.NoteEntity
import bg.taxfiller.__package__.model.Note

/** Rows to the domain model and back; pure. */
class NoteEntityMapper {
    fun toModel(entity: NoteEntity): Note = Note(entity.id, entity.ownerId, entity.label, entity.createdAt)

    fun toEntity(note: Note): NoteEntity = NoteEntity(note.id, note.ownerId, note.label, note.createdAt)
}

/** The domain model to the response shapes of the contract; pure. */
class NoteDtoMapper {
    fun toDto(note: Note): NoteDto = NoteDto(note.id.toString(), note.label, note.createdAt.toString())

    fun toDto(notes: List<Note>): NoteListDto = NoteListDto(notes.map { toDto(it) })
}
