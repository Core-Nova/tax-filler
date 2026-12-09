package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.model.Caller
import bg.taxfiller.compliance.model.RecordChange
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.model.TransitionContext
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** A record about to be created or changed: who, what it was ([before], opened; null on create) and its new [data]. */
data class Draft(
    val caller: Caller,
    val id: UUID,
    val before: StoredRecord?,
    val data: ObjectNode,
)

/**
 * What one record type adds to the shared create, change, move and delete: reference checks, derived fields and the
 * events of a change. Registered per type in config.
 */
interface RecordRules {
    val type: String

    /** Checks [draft] (references, duplicates) and returns the data to store, derived fields filled in. */
    fun prepare(draft: Draft): ObjectNode = draft.data

    /** The client group a record belongs to. */
    fun clientIdOf(draft: Draft): UUID? = uuidIn(draft.data, CLIENT_ID)

    /** The data after a move to [move]'s target (fields the move fills); may refuse it (422). */
    fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode = context.record.data

    /** The note of a move's history line (a rejection's comment), or null. */
    fun moveNote(context: TransitionContext): String? = null

    /** In the transaction of the change, after it is stored: events. [RecordChange.after] is null on delete. */
    fun saved(change: RecordChange) = Unit

    /** Why [record] may not be deleted (`not_draft`), or null. */
    fun deleteBlocker(record: StoredRecord): String? = null

    /** Whether the move [key] is offered now (a file is offered for submission once its checks are done). */
    fun offers(
        record: StoredRecord,
        key: String,
    ): Boolean = true

    companion object {
        const val CLIENT_ID = "clientId"
    }
}

/** The rules of every type, by type key. */
class RecordRulesRegistry(
    rules: List<RecordRules>,
) {
    private val byType = rules.associateBy { it.type }

    fun of(type: String): RecordRules = byType[type] ?: error("no rules for record type '$type'")
}

/** The UUID in [data]'s [field], or null when it is missing or not one. */
internal fun uuidIn(
    data: JsonNode,
    field: String,
): UUID? = data.path(field).takeIf { it.isTextual }?.let { runCatching { UUID.fromString(it.asText()) }.getOrNull() }
