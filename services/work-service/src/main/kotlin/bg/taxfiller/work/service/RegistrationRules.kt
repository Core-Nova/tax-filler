package bg.taxfiller.work.service

import bg.taxfiller.catalogue.RegistrationCatalogueData
import bg.taxfiller.catalogue.RegistrationCatalogues
import bg.taxfiller.catalogue.RegistrationType
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.Transition
import bg.taxfiller.work.model.RecordChange
import bg.taxfiller.work.model.RegistrationKind
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.model.WorkPermissions
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/** The registrations of the country the firm works in, for the rules, the follow-ups and `GET /v1/registration-types`. */
class RegistrationTypes(
    catalogues: RegistrationCatalogues,
    country: String,
) {
    val data: RegistrationCatalogueData =
        catalogues.of(country) ?: RegistrationCatalogueData(country, 1, true, "EUR", emptyMap(), emptyList())

    fun of(record: JsonNode): RegistrationType? = data.type(record.path(RegistrationKind.KIND).asText())
}

/**
 * Registrations and certificates (TX14): of a client group the caller may write; kind and client never change, the entity is
 * set once (a company being founded gets it later). The kind's data file gives the title, the documents (when none are sent), form,
 * authority, fee by `channel` and, from the event date, the day it is due: this class knows no term or amount. The moves
 * keep their dates and numbers, and every change brings the deadlines in step ([RegistrationDeadlines]).
 */
class RegistrationRules(
    private val clients: ClientReferences,
    private val types: RegistrationTypes,
    private val deadlines: RegistrationDeadlines,
    private val clock: Clock,
) : RecordRules {
    override val type = RegistrationKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val clientId = uuidIn(data, RecordRules.CLIENT_ID) ?: throw ValidationFailedException(RecordRules.CLIENT_ID, "required")
        clients.requireSameClient(draft.before, clientId)
        clients.requireClient(draft.caller, clientId, WorkPermissions.JOB_WRITE)
        requireSame(draft.before, data)
        val kind = types.of(data) ?: throw ValidationFailedException(RegistrationKind.KIND, "not_found")
        if (!kind.newEntity && !data.hasNonNull(RegistrationKind.ENTITY_ID)) {
            throw ValidationFailedException(RegistrationKind.ENTITY_ID, "required")
        }
        if (draft.before == null) fill(data, kind)
        derive(data, kind)
        return data
    }

    private fun requireSame(
        before: StoredRecord?,
        data: ObjectNode,
    ) {
        if (before == null) return
        if (data.path(RegistrationKind.KIND) != before.data.path(RegistrationKind.KIND)) {
            throw ValidationFailedException(RegistrationKind.KIND, "immutable")
        }
        val entity = before.data.path(RegistrationKind.ENTITY_ID)
        if (entity.isTextual && entity != data.path(RegistrationKind.ENTITY_ID)) {
            throw ValidationFailedException(RegistrationKind.ENTITY_ID, "immutable")
        }
    }

    /** What a new record takes from its kind when the member sent nothing: title and documents. */
    private fun fill(
        data: ObjectNode,
        kind: RegistrationType,
    ) {
        if (!data.hasNonNull(RegistrationKind.TITLE)) data.put(RegistrationKind.TITLE, kind.name.bg)
        if (data.has(RegistrationKind.DOCUMENTS)) return
        val documents = data.putArray(RegistrationKind.DOCUMENTS)
        kind.documents.forEach { document ->
            val line = documents.addObject().put(RegistrationKind.TITLE, document.name.bg)
            document.type?.let { line.put("docType", it) }
            line.put("notarised", document.notarised).put("optional", document.optional)
        }
    }

    /** The fields that follow from the kind, the event date and the way of filing. */
    private fun derive(
        data: ObjectNode,
        kind: RegistrationType,
    ) {
        data.put(RegistrationKind.AUTHORITY, kind.authority)
        kind.form?.let { data.put(RegistrationKind.FORM, it) }
        data.remove(listOf(RegistrationKind.DUE, RegistrationKind.FEE, RegistrationKind.FEE_VERIFY))
        dateIn(data, RegistrationKind.EVENT_DATE)?.let { event ->
            kind.term?.let { data.put(RegistrationKind.DUE, it.from(event).toString()) }
        }
        val fee = kind.fee ?: return
        val amount = if (data.path(RegistrationKind.CHANNEL).asText() == PAPER) fee.paper else fee.electronic
        data.putObject(RegistrationKind.FEE).put("amount", amount.toPlainString()).put("currency", types.data.currency)
        data.put(RegistrationKind.FEE_VERIFY, fee.verify)
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        MoveInputs.text(context, RegistrationKind.COMMENT, MAX_COMMENT)
        when (move.to) {
            RegistrationKind.PREPARING -> data.remove(RegistrationKind.MOVE_FIELDS)
            RegistrationKind.SIGNED -> data.put(RegistrationKind.SIGNED_ON, pastDay(context, RegistrationKind.SIGNED_ON))
            RegistrationKind.FILED -> filed(context, data)
            RegistrationKind.INSTRUCTIONS -> {
                val due = day(context, RegistrationKind.INSTRUCTIONS_DUE)
                data.put(
                    RegistrationKind.INSTRUCTIONS_DUE,
                    (due ?: throw problem(RegistrationKind.INSTRUCTIONS_DUE, "required")).toString(),
                )
            }
            RegistrationKind.ENTERED -> {
                data.put(RegistrationKind.ENTERED_ON, pastDay(context, RegistrationKind.ENTERED_ON))
                MoveInputs.text(context, RegistrationKind.ENTRY_NUMBER, MAX_NUMBER)?.let { data.put(RegistrationKind.ENTRY_NUMBER, it) }
            }
            RegistrationKind.REFUSED -> data.put(RegistrationKind.REFUSED_ON, pastDay(context, RegistrationKind.REFUSED_ON))
        }
        return data
    }

    /** Filed with its incoming number; an answer to instructions keeps the number and the day of the first filing. */
    private fun filed(
        context: TransitionContext,
        data: ObjectNode,
    ) {
        data.remove(RegistrationKind.INSTRUCTIONS_DUE)
        if (context.record.status == RegistrationKind.INSTRUCTIONS) return
        data.put(RegistrationKind.INCOMING_NUMBER, MoveInputs.requiredText(context, RegistrationKind.INCOMING_NUMBER, MAX_NUMBER))
        val day = pastDay(context, RegistrationKind.FILED_ON)
        data.put(RegistrationKind.FILED_ON, day)
        types.of(data)?.answerDays?.let { data.put(RegistrationKind.EXPECTED_ON, LocalDate.parse(day).plusDays(it.toLong()).toString()) }
    }

    override fun moveNote(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): String? = MoveInputs.text(context, RegistrationKind.COMMENT, MAX_COMMENT)

    override fun saved(change: RecordChange) = deadlines.follow(change.caller, change.before ?: change.after!!, change.after)

    /** One that reached the authority stays in the register: withdraw it instead. */
    override fun deleteBlocker(record: StoredRecord): String? =
        if (record.data.hasNonNull(RegistrationKind.INCOMING_NUMBER)) "filed" else null

    /** The day named in the move, today when none is; a day still to come is refused. */
    private fun pastDay(
        context: TransitionContext,
        field: String,
    ): String {
        val today = LocalDate.ofInstant(clock.instant(), AbsenceCover.FIRM_ZONE)
        val day = day(context, field) ?: today
        if (day.isAfter(today)) throw problem(field, "in_future")
        return day.toString()
    }

    private fun day(
        context: TransitionContext,
        field: String,
    ): LocalDate? = MoveInputs.text(context, field, ISO_DAY)?.let { parse(it) ?: throw problem(field, "invalid") }

    private fun problem(
        field: String,
        code: String,
    ) = ValidationFailedException("input.$field", code)

    private companion object {
        const val PAPER = "paper"
        const val MAX_COMMENT = 500
        const val MAX_NUMBER = 60
        const val ISO_DAY = 10
    }
}

private fun parse(text: String): LocalDate? = runCatching { LocalDate.parse(text) }.getOrNull()

/** The ISO date in [data]'s [field], or null. */
internal fun dateIn(
    data: JsonNode,
    field: String,
): LocalDate? = data.path(field).takeIf { it.isTextual }?.let { parse(it.asText()) }

/** The client group a registration belongs to (always one). */
internal fun clientOf(record: StoredRecord): UUID = record.clientId!!
