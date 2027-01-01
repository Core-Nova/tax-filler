package bg.taxfiller.practice.service

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.Authorities
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.KepKind
import bg.taxfiller.practice.model.PoaKind
import bg.taxfiller.practice.model.PracticePermissions
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.TransitionContext
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.util.UUID

/** The date a move's input gives in [field] (ISO), or null when it gives none; 400 `invalid` when it is not a date. */
internal fun dateInput(
    input: Map<String, Any?>,
    field: String,
): LocalDate? {
    val value = input[field] ?: return null
    return try {
        LocalDate.parse(value as? String ?: throw ValidationFailedException(field, "invalid"))
    } catch (_: DateTimeParseException) {
        throw ValidationFailedException(field, "invalid")
    }
}

/** What a power of attorney has to do with the client's portal: its full text (V45) and the notice to the contacts (AF59). */
data class PoaPortalSide(
    val texts: PoaTexts,
    val notices: SigningNotices,
)

/**
 * Powers of attorney: of an entity of a client group the caller may record them for (`poa.write`). The expiry is after
 * the signing date. Signing (`signedOn`) and registering (`registeredOn`) take their date from the move's input, or
 * today; a renewal takes the new signing date and expiry. Signing announces `practice.poa.signed.v1`. Only a draft is
 * deleted: a signed one stays on record (revoke it). The legal form a power of attorney needs is `[verify]` and is not
 * decided here.
 */
class PoaRules(
    private val clients: ClientReferences,
    private val events: PracticeEventRecorder,
    private val clock: Clock,
    private val projection: AccessProjection,
    private val portal: PoaPortalSide,
) : NoRules(PoaKind.type) {
    override fun prepare(draft: Draft): ObjectNode {
        val clientId = clientIdIn(draft.data)
        clients.requireSameClient(draft.before, clientId)
        val client = clients.requireClient(draft.caller, clientId, PracticePermissions.POA_WRITE)
        clients.requireEntity(draft.caller, client.id, uuidIn(draft.data, ENTITY_ID), ENTITY_ID)
        requireExpiryAfterSigning(draft.data)
        val data = holderAndCapabilities(draft)
        requireApprovedUnchanged(draft.before, data)
        return data
    }

    /** V45: what the client approved stays as approved (400 `approved`); to change it, revoke and prepare the power again. */
    private fun requireApprovedUnchanged(
        before: StoredRecord?,
        data: ObjectNode,
    ) {
        if (before == null || !before.data.path(PoaKind.APPROVED_AT).isTextual) return
        val changed = PoaContent.FIELDS.filter { PoaContent.value(before.data, it) != PoaContent.value(data, it) }
        if (changed.isNotEmpty()) throw ValidationFailedException(changed.map { FieldProblem(it, "approved") })
    }

    /**
     * AF33: a power is held by the firm (the default) or by one member (`holderId`, an active member of the firm; an id the
     * record already names is not checked again). `capabilities` come from the fixed list, sorted, no repeats.
     */
    private fun holderAndCapabilities(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val kind = data.path(HOLDER_KIND).asText(Authorities.HOLDER_FIRM)
        data.put(HOLDER_KIND, kind)
        val holder = uuidIn(data, HOLDER_ID)
        if (kind == Authorities.HOLDER_FIRM && data.has(HOLDER_ID)) throw ValidationFailedException(HOLDER_ID, "not_allowed")
        if (kind == Authorities.HOLDER_FIRM && data.has(HOLDER_NAME)) throw ValidationFailedException(HOLDER_NAME, "not_allowed")
        if (kind == Authorities.HOLDER_MEMBER) {
            if (holder == null) throw ValidationFailedException(HOLDER_ID, "required")
            val unchanged =
                draft.before
                    ?.data
                    ?.path(HOLDER_ID)
                    ?.asText() == holder.toString()
            if (!unchanged &&
                !projection.isActiveMember(draft.caller.firmId, holder.toString())
            ) {
                throw ValidationFailedException(HOLDER_ID, "not_member")
            }
        }
        if (data.has(CAPABILITIES)) {
            val wanted = data.path(CAPABILITIES).map { it.asText() }
            if (wanted.any { it !in Authorities.CAPABILITIES }) throw ValidationFailedException(CAPABILITIES, "invalid")
            val sorted = data.putArray(CAPABILITIES)
            wanted.distinct().sorted().forEach { sorted.add(it) }
        }
        return data
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        val today = AbsenceCover.dayOf(clock.instant())
        when (move.to) {
            PoaKind.SIGNED -> data.put(PoaKind.SIGNED_ON, (dateInput(context.input, PoaKind.SIGNED_ON) ?: today).toString())
            PoaKind.ACTIVE -> activated(context, data, today)
            PoaKind.SIGNING -> portal.texts.requireReady(context.record)
            PoaKind.DRAFT -> preparedAgain(data)
        }
        requireExpiryAfterSigning(data)
        return data
    }

    override fun saved(change: RecordChange) {
        val after = change.after ?: return
        if (after.status == PoaKind.SIGNED && change.before?.status != PoaKind.SIGNED) {
            events.poaSigned(after.firmId, change.caller.actorId, after.id, after.clientId)
        }
        // AF59: a power of attorney sent for signature is announced to the contacts who may sign it in the portal
        if (after.status == PoaKind.SIGNING &&
            change.before?.status == PoaKind.DRAFT
        ) {
            portal.notices.poaSent(after.firmId, after.clientId, after.id, uuidIn(after.data, PoaKind.PROPOSAL_ID))
        }
    }

    /** Only a draft, and never one whose text the client once approved: that approval is evidence and is kept (V45). */
    override fun deleteBlocker(record: StoredRecord): String? =
        when {
            record.status != PoaKind.DRAFT -> "not_draft"
            portal.texts.everApproved(record) -> "approved"
            else -> null
        }

    /** V45: a revoked power prepared again starts anew: the earlier approval no longer counts for it. */
    private fun preparedAgain(data: ObjectNode) {
        data.remove(listOf(PoaKind.APPROVED_AT, PoaKind.WITHDRAWN_AT))
        data.put(PoaKind.PREPARED_AT, clock.instant().toString())
    }

    /** Registered (from signed) or renewed (from renewing): the registration date, or the renewal's dates. */
    private fun activated(
        context: TransitionContext,
        data: ObjectNode,
        today: LocalDate,
    ) {
        if (context.record.status == PoaKind.SIGNED) {
            data.put(PoaKind.REGISTERED_ON, (dateInput(context.input, PoaKind.REGISTERED_ON) ?: today).toString())
            return
        }
        data.put(PoaKind.SIGNED_ON, (dateInput(context.input, PoaKind.SIGNED_ON) ?: today).toString())
        dateInput(context.input, PoaKind.EXPIRES_ON)?.let { data.put(PoaKind.EXPIRES_ON, it.toString()) }
    }

    private fun requireExpiryAfterSigning(data: ObjectNode) {
        val signed = dateIn(data, PoaKind.SIGNED_ON) ?: return
        val expires = dateIn(data, PoaKind.EXPIRES_ON) ?: return
        if (!expires.isAfter(signed)) throw ValidationFailedException(PoaKind.EXPIRES_ON, "before_signed")
    }

    private companion object {
        const val ENTITY_ID = "entityId"
        const val HOLDER_KIND = "holderKind"
        const val HOLDER_ID = "holderId"
        const val HOLDER_NAME = "holderName"
        const val CAPABILITIES = "capabilities"
    }
}

/**
 * The KEP register: one certificate per holder (409 `duplicate`), a member (account id, not checked here: this service
 * keeps no member list) or a contact of a client group the caller may record for. Holder and kind never change.
 * Installing a renewed certificate takes its expiry, which must be later than the old one.
 */
class KepRules(
    private val clients: ClientReferences,
    private val reader: RecordReader,
) : RecordRules {
    override val type = KepKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        if (!data.path(HOLDER_KIND).isTextual) data.put(HOLDER_KIND, MEMBER)
        val before = draft.before
        if (before != null) {
            requireUnchanged(before.data.path(HOLDER_ID).asText(), data.path(HOLDER_ID).asText(), HOLDER_ID)
            requireUnchanged(before.data.path(HOLDER_KIND).asText(MEMBER), data.path(HOLDER_KIND).asText(), HOLDER_KIND)
        }
        holderClient(draft.copy(data = data))
        val holder = data.path(HOLDER_ID).asText()
        val taken = reader.withField(RecordTables.KEP, draft.caller.firmId, HOLDER_ID, holder).any { it.id != draft.id }
        if (taken) throw DuplicateRecordException()
        return data
    }

    /** A contact's client group (checked by [prepare]); a member's certificate belongs to none (its own id). */
    override fun clientIdOf(draft: Draft): UUID {
        if (draft.data.path(HOLDER_KIND).asText(MEMBER) != CONTACT) return draft.id
        return reader.find(RecordTables.CONTACT, draft.caller.firmId, uuidIn(draft.data, HOLDER_ID)!!)!!.clientId
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        if (move.to != KepKind.VALID) return data
        val expires = dateInput(context.input, KepKind.EXPIRES_ON) ?: throw ValidationFailedException(KepKind.EXPIRES_ON, "required")
        val old = dateIn(data, KepKind.EXPIRES_ON)
        if (old != null && !expires.isAfter(old)) throw ValidationFailedException(KepKind.EXPIRES_ON, "not_later")
        data.put(KepKind.EXPIRES_ON, expires.toString())
        return data
    }

    /** The client group of a contact holder (checked: a contact of a client the caller may write for), or null. */
    private fun holderClient(draft: Draft): UUID? {
        if (draft.data.path(HOLDER_KIND).asText(MEMBER) != CONTACT) return null
        val contact = uuidIn(draft.data, HOLDER_ID)?.let { reader.find(RecordTables.CONTACT, draft.caller.firmId, it) }
        val client = clients.requireClient(draft.caller, contact?.clientId, PracticePermissions.POA_WRITE, HOLDER_ID)
        return client.id
    }

    private fun requireUnchanged(
        before: String,
        now: String,
        field: String,
    ) {
        if (before != now) throw ValidationFailedException(field, "immutable")
    }

    private companion object {
        const val HOLDER_ID = "holderId"
        const val HOLDER_KIND = "holderKind"
        const val MEMBER = "member"
        const val CONTACT = "contact"
    }
}
