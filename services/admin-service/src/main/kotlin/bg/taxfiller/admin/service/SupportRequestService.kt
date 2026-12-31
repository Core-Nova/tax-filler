package bg.taxfiller.admin.service

import bg.taxfiller.admin.entity.SupportReplyEntity
import bg.taxfiller.admin.entity.SupportRequestEntity
import bg.taxfiller.admin.mapper.HelpSupportEntityMapper
import bg.taxfiller.admin.model.SupportRequest
import bg.taxfiller.admin.model.SupportRequestSummary
import bg.taxfiller.admin.model.SupportStatus
import bg.taxfiller.admin.repository.SupportRequestReader
import bg.taxfiller.admin.repository.SupportRequestWriter
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/**
 * A person's own support requests (OP08). The owner is the token `sub`: the controller declares `account.manage` on the
 * caller's own data (in person), and this service only ever reads rows of that owner, so another person's request is
 * not found. Messages are personal data: log lines hold ids and the category only.
 */
@Transactional
class SupportRequestService(
    private val reader: SupportRequestReader,
    private val writer: SupportRequestWriter,
    private val input: HelpSupportInput,
    private val mapper: HelpSupportEntityMapper,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(SupportRequestService::class.java)

    fun create(
        principal: Principal,
        category: String?,
        message: String?,
    ): SupportRequest {
        val chosen = input.category(category)
        val text = input.message(message)
        if (reader.countNotClosed(principal.subject) >= MAX_NOT_CLOSED) {
            throw ConflictException("too_many_open_requests", "Too many open requests")
        }
        val now = clock.instant()
        val entity =
            SupportRequestEntity(UUID.randomUUID(), principal.subject, chosen.key, text, SupportStatus.OPEN.key, now, now, null, null)
        writer.insert(entity)
        log.info("support request {} created, category {}", entity.id, chosen.key)
        return mapper.toRequest(entity, emptyList())
    }

    fun own(principal: Principal): List<SupportRequest> {
        val requests = reader.listByOwner(principal.subject)
        val replies = reader.replies(requests.map { it.id }).groupBy { it.requestId }
        return requests.map { mapper.toRequest(it, replies[it.id].orEmpty()) }
    }

    fun own(
        principal: Principal,
        id: String,
    ): SupportRequest {
        val found = reader.find(input.id(id, REQUEST_NOT_FOUND))
        if (found == null || found.ownerId != principal.subject) throw NotFoundException(REQUEST_NOT_FOUND)
        return mapper.toRequest(found, reader.replies(listOf(found.id)))
    }

    /** M14: everything [own] lists, for the person's data export; the log line holds the count only. */
    fun export(principal: Principal): List<SupportRequest> {
        val requests = own(principal)
        log.info("data exported user={} support requests={}", principal.subject, requests.size)
        return requests
    }

    companion object {
        /** A person may have this many requests that are not closed; one more is refused (409). */
        const val MAX_NOT_CLOSED = 5
    }
}

/**
 * The support inbox in the admin panel (OP08): staff read, answer and close requests. The controller declares the
 * permission (SUPPORT and ADMIN); the answering staff member is stored as the token's audit actor. Never logs a message.
 */
@Transactional
class SupportInboxService(
    private val reader: SupportRequestReader,
    private val writer: SupportRequestWriter,
    private val input: HelpSupportInput,
    private val mapper: HelpSupportEntityMapper,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(SupportInboxService::class.java)

    fun inbox(status: String?): List<SupportRequestSummary> =
        reader.listByStatus(input.status(status).key, INBOX_LIMIT).map(mapper::toSummary)

    fun one(id: String): SupportRequest {
        val found = load(id)
        return mapper.toRequest(found, reader.replies(listOf(found.id)))
    }

    fun reply(
        principal: Principal,
        id: String,
        message: String?,
    ): SupportRequest {
        val text = input.message(message)
        val found = load(id)
        if (found.status == SupportStatus.CLOSED.key) throw ConflictException("request_closed", "Request is closed")
        val now = clock.instant()
        writer.insertReply(SupportReplyEntity(UUID.randomUUID(), found.id, principal.auditActor, text, now))
        writer.updateStatus(found.copy(status = SupportStatus.ANSWERED.key, updatedAt = now))
        log.info("support request {} answered by {}", found.id, principal.auditActor)
        return one(id)
    }

    /** Closing a closed request changes nothing. */
    fun close(
        principal: Principal,
        id: String,
    ): SupportRequest {
        val found = load(id)
        if (found.status != SupportStatus.CLOSED.key) {
            val now = clock.instant()
            writer.updateStatus(
                found.copy(status = SupportStatus.CLOSED.key, updatedAt = now, closedAt = now, closedBy = principal.auditActor),
            )
            log.info("support request {} closed by {}", found.id, principal.auditActor)
        }
        return one(id)
    }

    private fun load(id: String): SupportRequestEntity =
        reader.find(input.id(id, REQUEST_NOT_FOUND)) ?: throw NotFoundException(REQUEST_NOT_FOUND)

    companion object {
        /** The inbox shows at most this many requests of one status, oldest first. */
        const val INBOX_LIMIT = 200
    }
}

const val REQUEST_NOT_FOUND = "request_not_found"
