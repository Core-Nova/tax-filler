package bg.taxfiller.work.service

import bg.taxfiller.web.NotFoundException
import bg.taxfiller.work.dto.PortalProgress
import bg.taxfiller.work.dto.PortalRequest
import bg.taxfiller.work.dto.PortalRequestLine
import bg.taxfiller.work.dto.PortalRequestList
import bg.taxfiller.work.model.Caller
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.RequestKind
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
        if (!flags.enabled(FeatureFlags.DOCUMENT_REQUESTS, caller.firmId.toString(), emptySet())) throw NotFoundException()
        return transactions.inFirm(caller.firmId) {
            val grants = directory.grants(caller.firmId, caller.sub, UPLOAD)
            val found = store.forClients(caller.firmId, grants.map { it.clientId }.distinct(), LIMIT).map(rows::toModel)
            PortalRequestList(found.filter { visible(it, grants) }.map(::view))
        }
    }

    private fun visible(
        request: StoredRecord,
        grants: List<PortalGrant>,
    ): Boolean {
        val entities = request.data.path("entityIds").map { it.asText() }
        return grants.any {
            it.clientId == request.clientId &&
                (it.entityIds.isEmpty() || entities.isEmpty() || entities.any(it.entityIds::contains))
        }
    }

    private fun view(request: StoredRecord): PortalRequest {
        val lines = request.data.path(RequestKind.ITEMS).map(::line)
        val required = lines.filter { it.required }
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
        )
    }

    private fun line(item: JsonNode) =
        PortalRequestLine(
            id = UUID.fromString(item.path(RequestRules.ID).asText()),
            title = item.path(RequestRules.TITLE).asText(),
            kind = item.path("kind").asText(null),
            period = item.path("period").asText(null),
            note = item.path("note").asText(null),
            required = item.path(RequestRules.REQUIRED).asBoolean(true),
            received = item.path(RequestRules.RECEIVED).asBoolean(false),
        )

    private companion object {
        const val UPLOAD = "upload"
        const val LIMIT = 100
    }
}
