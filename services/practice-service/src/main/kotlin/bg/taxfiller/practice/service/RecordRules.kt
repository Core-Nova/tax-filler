package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** A record about to be created or edited: who, what it was ([before], null on create) and its new [data]. */
data class Draft(
    val caller: Caller,
    val id: UUID,
    val before: StoredRecord?,
    val data: ObjectNode,
)

/**
 * What one record type adds to the shared create, edit, move and delete: reference checks, derived fields and the
 * events of a change. Registered per type in config; a type without special rules uses [NoRules].
 */
interface RecordRules {
    val type: String

    /** Checks [draft] (references, uniqueness, fields that never change) and returns the data to store. */
    fun prepare(draft: Draft): ObjectNode = draft.data

    /** The client group a record belongs to. */
    fun clientIdOf(draft: Draft): UUID

    /** The data after a move to [move]'s target (fields the move's input fills). */
    fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode = context.record.data

    /** In the transaction of the change, after it is stored: projections and events. [RecordChange.after] is null on delete. */
    fun saved(change: RecordChange) = Unit

    /** Why [record] may not be deleted (`has_contacts`), or null. */
    fun deleteBlocker(record: StoredRecord): String? = null

    /** The commands (not transitions) [caller] may give [record] now, such as a proposal's `send`; asked when it is not locked. */
    fun commands(
        caller: Caller,
        record: StoredRecord,
    ): List<RecordAction> = emptyList()

    /** The fields the server derives, added to records about to be shown. */
    fun decorate(
        firmId: UUID,
        records: List<StoredRecord>,
    ): List<StoredRecord> = records
}

/** Rules of a record type that belongs to a client group through `data.clientId` and has nothing else special. */
open class NoRules(
    override val type: String,
) : RecordRules {
    override fun clientIdOf(draft: Draft): UUID = UUID.fromString(draft.data.path(CLIENT_ID).asText())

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
