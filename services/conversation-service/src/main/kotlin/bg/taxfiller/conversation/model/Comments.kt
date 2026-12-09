package bg.taxfiller.conversation.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.Instant
import java.util.UUID

/**
 * A reference to a record of any service, `<service>:<type>:<uuid>` (contract `RecordRef`, `work:job:{id}`): the key
 * of a comment thread. [text] is the reference as written, lower case.
 */
data class RecordReference(
    val service: String,
    val type: String,
    val id: UUID,
) {
    val text: String get() = "$service:$type:$id"

    /** `work:job`, the key [RecordReads] routes on. */
    val kind: String get() = "$service:$type"

    companion object {
        private val PATTERN = Regex("^([a-z]+):([a-z-]+):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$")

        /** The reference in [text], or null when it is not one. */
        fun parse(text: String?): RecordReference? {
            val match = PATTERN.matchEntire(text?.trim().orEmpty()) ?: return null
            val (service, type, id) = match.destructured
            return RecordReference(service, type, UUID.fromString(id))
        }
    }
}

/** A record the caller may read, as the owning service told: its client group (null when it has none). */
data class ReadableRecord(
    val clientId: UUID?,
)

/**
 * Whether a caller may read a record named by a [RecordReference], asked of the service that owns it. [bearerToken] is
 * the caller's own token, forwarded, so the owner decides with its own rules. Null when the caller may not read it or
 * it does not exist (the comment routes answer 404 then). Throws [RecordOwnerUnavailableException] when the owner
 * cannot be asked.
 */
fun interface RecordReads {
    fun readable(
        caller: Caller,
        ref: RecordReference,
        bearerToken: String?,
    ): ReadableRecord?
}

/**
 * One stored comment: on record [record] (its client group [clientId], as the owner said when it was written), by
 * [authorId] (account id), mentioning [mentions]. Its text is sealed apart and erased on delete ([deletedAt] set; the
 * row stays as a "comment deleted" line).
 */
data class StoredComment(
    val id: UUID,
    val firmId: UUID,
    val record: String,
    val clientId: UUID?,
    val authorId: String,
    val mentions: List<String>,
    val version: Int,
    val createdAt: Instant,
    val editedAt: Instant?,
    val deletedAt: Instant?,
)

/** A comment as a reader sees it: the stored row with its text opened (empty once deleted). */
data class CommentView(
    val comment: StoredComment,
    val body: String,
)

data class CommentPageView(
    val items: List<CommentView>,
    val nextCursor: String?,
)

/** 400 `mention_not_allowed`: a mentioned id is not an active member who may read the record. Names the field only. */
class MentionNotAllowedException(
    fields: List<String>,
) : ProblemException(
        HttpStatus.BAD_REQUEST,
        "mention_not_allowed",
        "Only active members who may read the record can be mentioned",
        extensions = mapOf("errors" to fields.map { mapOf("field" to it, "code" to "mention_not_allowed") }),
    )

/** 503 `record_owner_unavailable`: the service that owns a commented record could not be asked; try again shortly. */
class RecordOwnerUnavailableException :
    ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "record_owner_unavailable", "The record's service cannot be reached")

/** A new comment: the record it is on, its text and the mentioned account ids (checked request body). */
data class NewComment(
    val record: String?,
    val body: String,
    val mentions: List<String>,
)

/** An edit of a comment (merge patch): a new text and a new mention list, each null when left as it is. */
data class CommentChange(
    val body: String?,
    val mentions: List<String>?,
)
