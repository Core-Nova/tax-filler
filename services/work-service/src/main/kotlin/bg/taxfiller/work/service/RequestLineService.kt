package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceCover
import bg.taxfiller.records.IfMatch
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.dto.PortalRequest
import bg.taxfiller.work.event.LineChangeFacts
import bg.taxfiller.work.event.WorkEventRecorder
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.LineActor
import bg.taxfiller.work.model.LineChangeReason
import bg.taxfiller.work.model.LineMove
import bg.taxfiller.work.model.LineMoves
import bg.taxfiller.work.model.LineState
import bg.taxfiller.work.model.RecordView
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.RequestLineFields
import bg.taxfiller.work.model.RequestProgress
import bg.taxfiller.work.model.ReturnNoticeKeys
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.UntilTooFarException
import bg.taxfiller.work.model.ValidationFailedException
import bg.taxfiller.work.repository.PortalDirectory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate
import java.util.UUID

/** What a line move carries: her note (`dont-have`), the day (`later`), the firm's reason (`reject`). */
data class LineInput(
    val note: String? = null,
    val until: LocalDate? = null,
    val code: String? = null,
)

/** One move of line [itemId] of request [requestId]: [action] (the route's last segment), its [input], the `If-Match`. */
data class LineCommand(
    val requestId: UUID,
    val itemId: UUID,
    val action: String,
    val input: LineInput,
    val ifMatch: String?,
)

/** What the line moves use besides the record core. */
data class LinePorts(
    val writer: RequestWriter,
    val portal: PortalDirectory,
    val portalView: PortalRequestService,
    val items: RequestItemService,
    val events: WorkEventRecorder,
    val flags: FeatureFlags,
)

/**
 * A line's state moved by hand (AF58, flag `portal.return_documents`, read per firm: off, every route is 404). The
 * client, a portal contact with the `upload` right on the request's client group who also holds one of its entities
 * (another client's contact gets 404), says she does not have a document (`dont-have`, her note at most 500
 * characters), that it comes later (`later`, a day after today and at most 12 months ahead, else 400 `until_too_far`)
 * or takes either back (`reopen`). A member with `job.write` accepts a file, sends it back with a reason the client sees
 * (`reject`: `work.request.item_rejected` to the contacts, no reason text in the notice) or reopens a line. A move the
 * line's state does not allow is 409 `transition_not_allowed`; all take `If-Match` on the request. Each move writes
 * `work.request.item_changed.v1` and keeps the request's status in step ([RequestProgress]).
 */
class RequestLineService(
    core: RecordCore,
    private val ports: LinePorts,
) {
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock

    fun clientMove(
        caller: Caller,
        command: LineCommand,
    ): PortalRequest =
        transactions.inFirm(caller.firmId) {
            requireOn(caller)
            val current = ports.writer.locked(caller, command.requestId)
            val grants = ports.portal.grants(caller.firmId, caller.sub, UPLOAD)
            if (!ports.portalView.visible(current, grants)) throw NotFoundException()
            IfMatch.require(command.ifMatch, current.version)
            val updated = move(caller, current, command.itemId, LineMoves.of(LineActor.CLIENT, command.action), command.input)
            ports.portalView.view(updated, rich = true)
        }

    fun firmMove(
        caller: Caller,
        command: LineCommand,
    ): RecordView =
        transactions.inFirm(caller.firmId) {
            requireOn(caller)
            val current = ports.writer.locked(caller, command.requestId)
            IfMatch.require(command.ifMatch, current.version)
            val updated = move(caller, current, command.itemId, LineMoves.of(LineActor.FIRM, command.action), command.input)
            views.view(RequestKind, caller, updated)
        }

    /**
     * The sweep (AF58): the `not_available_yet` lines of open request [id] whose day has come (`availableFrom` today or
     * earlier, or none) are `needed` again (`work.request.item_changed.v1`, reason `sweep`) and the client's contacts who
     * upload get `work.request.item_available` once for the request. Call inside the firm's transaction; answers
     * whether a line moved. Nothing is reminded about a line before its day.
     */
    fun releaseDue(
        firmId: UUID,
        id: UUID,
        today: LocalDate,
    ): Boolean {
        val system = Caller.system(firmId)
        val current = ports.writer.locked(system, id)
        if (current.status !in RequestKind.OPEN) return false
        val data = current.data.deepCopy()
        val due =
            data
                .path(RequestKind.ITEMS)
                .filterIsInstance<ObjectNode>()
                .filter { LineState.of(it) == LineState.NOT_AVAILABLE_YET && !later(it, today) }
        if (due.isEmpty()) return false
        due.forEach { it.put(RequestLineFields.STATE, LineState.NEEDED) }
        val status = RequestProgress.statusAfter(current.status, data.path(RequestKind.ITEMS))
        val updated = ports.writer.save(system, current, status ?: current.status, data)
        due.forEach {
            val itemId = UUID.fromString(it.path(RequestLineFields.ID).asText())
            val change =
                LineChangeFacts(
                    firmId,
                    current.id,
                    current.clientId!!,
                    itemId,
                    LineState.NOT_AVAILABLE_YET,
                    LineState.NEEDED,
                    LineChangeReason.SWEEP,
                )
            ports.events.requestItemChanged(null, change)
        }
        ports.items.notifyContacts(system, updated, ReturnNoticeKeys.ITEM_AVAILABLE)
        return true
    }

    private fun later(
        item: ObjectNode,
        today: LocalDate,
    ): Boolean =
        item
            .path(RequestLineFields.AVAILABLE_FROM)
            .asText(null)
            ?.let(LocalDate::parse)
            ?.isAfter(today) ?: false

    private fun requireOn(caller: Caller) {
        if (!ports.flags.enabled(FeatureFlags.RETURN_DOCUMENTS, caller.firmId.toString(), emptySet())) throw NotFoundException()
    }

    private fun move(
        caller: Caller,
        current: StoredRecord,
        itemId: UUID,
        move: LineMove,
        input: LineInput,
    ): StoredRecord {
        val data = current.data.deepCopy()
        val item =
            data
                .path(RequestKind.ITEMS)
                .filterIsInstance<ObjectNode>()
                .firstOrNull { it.path(RequestLineFields.ID).asText() == itemId.toString() } ?: throw NotFoundException()
        val from = LineState.of(item)
        val to = LineMoves.target(move, from)
        fill(item, move, input)
        item.put(RequestLineFields.STATE, to)
        item.put(RequestLineFields.RECEIVED, to in LineState.RECEIVED)
        val status = RequestProgress.statusAfter(current.status, data.path(RequestKind.ITEMS))
        status?.let { RequestKind.receipts.move(current.status, it, TransitionContext(caller, current, emptyMap())) }
        val updated = ports.writer.save(caller, current, status ?: current.status, data)
        val reason = if (move.actor == LineActor.CLIENT) LineChangeReason.CLIENT else LineChangeReason.FIRM
        ports.events.requestItemChanged(
            caller.eventActorId,
            LineChangeFacts(caller.firmId, current.id, current.clientId!!, itemId, from, to, reason),
        )
        if (move.action == LineMoves.REJECT) ports.items.notifyContacts(caller, updated, ReturnNoticeKeys.ITEM_REJECTED)
        return updated
    }

    /** The fields a move writes besides the state: her note, the day, the firm's reason; reopening clears them. */
    private fun fill(
        item: ObjectNode,
        move: LineMove,
        input: LineInput,
    ) {
        when (move.action) {
            LineMoves.DONT_HAVE ->
                input.note
                    ?.trim()
                    ?.takeIf { it.isNotEmpty() }
                    ?.let { item.put(RequestLineFields.STATE_NOTE, it) }
            LineMoves.LATER -> item.put(RequestLineFields.AVAILABLE_FROM, until(input.until).toString())
            LineMoves.REJECT -> item.set<ObjectNode>(RequestLineFields.REJECT_REASON, reason(item, input))
            LineMoves.REOPEN -> item.remove(RequestLineFields.STATE_NOTE)
        }
    }

    private fun until(until: LocalDate?): LocalDate {
        val day = until ?: throw ValidationFailedException(UNTIL, "required")
        val today = LocalDate.ofInstant(clock.instant(), AbsenceCover.FIRM_ZONE)
        if (!day.isAfter(today)) throw ValidationFailedException(UNTIL, "not_future")
        if (day.isAfter(today.plusMonths(MAX_MONTHS))) throw UntilTooFarException()
        return day
    }

    private fun reason(
        item: ObjectNode,
        input: LineInput,
    ): ObjectNode {
        val code = input.code ?: throw ValidationFailedException(CODE, "required")
        val reason = item.objectNode().put(CODE, code)
        input.note
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?.let { reason.put(NOTE, it) }
        return reason
    }

    private companion object {
        const val UPLOAD = "upload"
        const val UNTIL = "until"
        const val CODE = "code"
        const val NOTE = "note"
        const val MAX_MONTHS = 12L
    }
}
