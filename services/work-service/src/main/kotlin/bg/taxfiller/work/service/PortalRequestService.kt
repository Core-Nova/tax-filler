package bg.taxfiller.work.service

import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.dto.PortalProgress
import bg.taxfiller.work.dto.PortalRequest
import bg.taxfiller.work.dto.PortalRequestLine
import bg.taxfiller.work.dto.PortalRequestList
import bg.taxfiller.work.dto.RejectReason
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.LineState
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.RequestLineFields
import bg.taxfiller.work.model.StoredRecord
import bg.taxfiller.work.repository.PortalDirectory
import bg.taxfiller.work.repository.PortalGrant
import bg.taxfiller.work.repository.PortalRequestStore
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/**
 * The checklist a client sees (AF09, flag `firm.document_requests`: off is 404): the open and complete requests of the
 * client groups the contact holds the `upload` right on, narrowed to the entities their access names (a request
 * without entities is for the whole group). A contact without such access gets an empty list; the files are uploaded
 * line by line through document-service. No internal ids besides the request's, its lines' and the client group's.
 *
 * AF58 (flag `portal.return_documents`): the list is served when either flag is on; with it on, a line carries its
 * state, why, where, from when, her note and the firm's reason for sending a file back, the request its `version` (the
 * `If-Match` of the line routes), `kind` and `caseId`. With it off, a return's request is not listed.
 */
class PortalRequestService(
    core: RecordCore,
    private val directory: PortalDirectory,
    private val store: PortalRequestStore,
    private val flags: FeatureFlags,
) {
    private val transactions = core.transactions
    private val rows = core.store.rows

    fun list(caller: Caller): PortalRequestList {
        val firm = caller.firmId.toString()
        val lines = flags.enabled(FeatureFlags.RETURN_DOCUMENTS, firm, emptySet())
        if (!lines && !flags.enabled(FeatureFlags.DOCUMENT_REQUESTS, firm, emptySet())) throw NotFoundException()
        return transactions.inFirm(caller.firmId) {
            val grants = directory.grants(caller.firmId, caller.sub, UPLOAD)
            val found = store.forClients(caller.firmId, grants.map { it.clientId }.distinct(), LIMIT).map(rows::toModel)
            PortalRequestList(
                found
                    .filter { visible(it, grants) }
                    .filter { lines || it.data.path(RequestKind.KIND).asText("") != RequestKind.KIND_RETURN }
                    .map { view(it, lines) },
            )
        }
    }

    /** Whether one of [grants] covers [request]: its client group, and its entities when both name some. */
    fun visible(
        request: StoredRecord,
        grants: List<PortalGrant>,
    ): Boolean {
        val entities = request.data.path("entityIds").map { it.asText() }
        return grants.any {
            it.clientId == request.clientId &&
                (it.entityIds.isEmpty() || entities.isEmpty() || entities.any(it.entityIds::contains))
        }
    }

    /** The request as the client sees it; [rich] (AF58) adds the line states and the request's version. */
    fun view(
        request: StoredRecord,
        rich: Boolean,
    ): PortalRequest {
        val lines =
            request.data
                .path(RequestKind.ITEMS)
                .filter { !rich || LineState.of(it) != LineState.WITHDRAWN || it.has(RequestLineFields.DOCUMENT_ID) }
                .map { line(it, rich) }
        val required = lines.filter { it.required && it.state != LineState.WITHDRAWN }
        return PortalRequest(
            id = request.id,
            clientId = request.clientId!!,
            title = request.data.path("title").asText(null),
            status = request.status,
            due =
                request.data
                    .path("due")
                    .asText(null)
                    ?.let(LocalDate::parse),
            progress = PortalProgress(required.count { it.received }, required.size),
            lines = lines,
            version = if (rich) request.version else null,
            kind = if (rich) request.data.path(RequestKind.KIND).asText(null) else null,
            caseId = if (rich) uuidIn(request.data, RequestKind.CASE_ID) else null,
        )
    }

    private fun line(
        item: JsonNode,
        rich: Boolean,
    ): PortalRequestLine {
        val base =
            PortalRequestLine(
                id = UUID.fromString(item.path(RequestLineFields.ID).asText()),
                title = item.path(RequestLineFields.TITLE).asText(),
                kind = item.path("kind").asText(null),
                period = item.path("period").asText(null),
                note = item.path("note").asText(null),
                required = item.path(RequestLineFields.REQUIRED).asBoolean(true),
                received = item.path(RequestLineFields.RECEIVED).asBoolean(false),
            )
        if (!rich) return base
        val reason = item.path(RequestLineFields.REJECT_REASON)
        return base.copy(
            state = LineState.of(item),
            docType = item.path(RequestLineFields.DOC_TYPE).asText(null),
            copy = item.path(RequestLineFields.COPY).takeIf { it.isInt }?.asInt(),
            why = texts(item.path(RequestLineFields.WHY)),
            where = texts(item.path(RequestLineFields.WHERE)),
            availableFrom = item.path(RequestLineFields.AVAILABLE_FROM).asText(null)?.let(LocalDate::parse),
            stateNote = item.path(RequestLineFields.STATE_NOTE).asText(null),
            rejectReason = if (reason.isObject) RejectReason(reason.path("code").asText(null), reason.path("note").asText(null)) else null,
            portalKind = item.path(RequestLineFields.PORTAL_KIND).asText(null),
        )
    }

    private fun texts(node: JsonNode): Map<String, String>? =
        if (node.isObject) node.properties().associate { (key, value) -> key to value.asText() } else null

    private companion object {
        const val UPLOAD = "upload"
        const val LIMIT = 100
    }
}
