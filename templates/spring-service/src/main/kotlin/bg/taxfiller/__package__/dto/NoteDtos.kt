package bg.taxfiller.__package__.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size

/** Body of `POST /__short__/me/notes`. */
data class NewNoteDto(
    @field:NotBlank
    @field:Size(max = 200)
    val label: String = "",
)

/** One note in a response. */
data class NoteDto(
    val id: String,
    val label: String,
    val createdAt: String,
)

/** `GET /__short__/me/notes`: the caller's notes, newest first. */
data class NoteListDto(
    val items: List<NoteDto>,
)

/** `GET /__short__/me/notes/count` (flag `__snake__.note_count`). */
data class NoteCountDto(
    val count: Long,
)
