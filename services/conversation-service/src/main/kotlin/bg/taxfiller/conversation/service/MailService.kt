package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.ClientNames
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.RecordPageView
import bg.taxfiller.conversation.model.RecordQuery
import bg.taxfiller.conversation.model.RecordTables
import bg.taxfiller.conversation.model.RecordView
import bg.taxfiller.conversation.model.StoredRecord
import bg.taxfiller.conversation.model.TemplateKind
import bg.taxfiller.conversation.model.ValidationFailedException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/**
 * Firm e-mail: the list (`q` is a whole subject, matched through its keyed index: subjects are sealed) and the create.
 * A create naming a live template takes the subject and body it leaves out from the template, with `{{client}}` and
 * `{{entity}}` filled from practice-service (the caller's token forwarded: practice decides) and every other placeholder
 * left for the author; a mail with a placeholder left is not sent. The template is read in its own firm transaction and
 * the names before the create's, so no HTTP call holds a database transaction open.
 */
class MailService(
    core: RecordCore,
    private val queries: RecordQueryService,
    private val commands: RecordCommandService,
    private val names: ClientNames,
) {
    private val store = core.store
    private val transactions = core.transactions
    private val sealed = core.sealed

    fun list(
        caller: Caller,
        query: RecordQuery,
    ): RecordPageView =
        queries.list(
            MailKind,
            caller,
            query.copy(
                q = null,
                indexes =
                    query.q
                        ?.trim()
                        ?.takeIf { it.isNotEmpty() }
                        ?.let(sealed::textIndexes),
            ),
        )

    fun create(
        caller: Caller,
        command: CreateCommand,
        bearerToken: String?,
    ): RecordView = commands.create(MailKind, caller, command.copy(data = filled(caller, command.data, bearerToken)))

    /** [data] with the subject and body its template gives, when it names one and leaves them out. */
    private fun filled(
        caller: Caller,
        data: ObjectNode,
        bearerToken: String?,
    ): ObjectNode {
        val templateId = uuidIn(data, MailKind.TEMPLATE_ID) ?: return data
        val template = transactions.inFirm(caller.firmId) { usableTemplate(caller, templateId) }
        val wanted = listOf(MailKind.SUBJECT, MailKind.BODY).filter { data.path(it).asText("").isBlank() }
        if (wanted.isEmpty()) return data
        val clientId = uuidIn(data, RecordRules.CLIENT_ID) ?: return data
        val values = names.names(clientId, uuidIn(data, MailKind.ENTITY_ID), bearerToken)
        val result = data.deepCopy()
        wanted.forEach { field ->
            val text = template.data.path(field).asText("")
            if (text.isNotEmpty()) result.put(field, Placeholders.fill(text, values))
        }
        return result
    }

    private fun usableTemplate(
        caller: Caller,
        templateId: UUID,
    ): StoredRecord {
        val template =
            store.reader.find(RecordTables.TEMPLATE, caller.firmId, templateId)?.let(store.rows::toModel)
                ?: throw ValidationFailedException(MailKind.TEMPLATE_ID, "not_found")
        if (template.status != TemplateKind.LIVE) throw ValidationFailedException(MailKind.TEMPLATE_ID, "not_live")
        return template
    }
}
