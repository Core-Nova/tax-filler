package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.Caller
import bg.taxfiller.identity.model.ErasureStatus
import bg.taxfiller.identity.model.ServiceErasure
import bg.taxfiller.identity.repository.AccountErasureRepository
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID

/** The services expected to confirm an erasure (`taxfiller.identity.erasure.expected-services`). */
data class ExpectedErasureServices(
    val names: List<String>,
)

/**
 * Keeps track of which services confirmed that they erased a deleted account (`user.erasure_completed`)
 * and reports it to support and administrators.
 */
@Service
class ErasureStatusService(
    private val accounts: AccountErasureRepository,
    private val expected: ExpectedErasureServices,
    private val access: AdminAccessPolicy,
    private val audit: AdminAudit,
) {
    private val log = LoggerFactory.getLogger(ErasureStatusService::class.java)

    /** Records a confirmation once. Ignored (logged) for an account that is not deleted or a service nobody expects. */
    @Transactional
    fun confirmed(
        userId: UUID,
        service: String,
        at: Instant,
    ) {
        if (service !in expected.names) {
            log.warn("erasure confirmation from an unexpected service ignored service={}", service.take(MAX_SERVICE_NAME))
            return
        }
        val account = accounts.find(userId)
        if (account?.deletedAt == null) {
            log.warn("erasure confirmation for an account that is not deleted ignored user={}", userId)
            return
        }
        accounts.confirm(userId, service, at)
    }

    /** For SUPPORT and ADMIN; 404 unless the account exists and is deleted. Audited like the other admin calls. */
    fun status(
        caller: Caller,
        userId: UUID,
    ): ErasureStatus {
        try {
            access.requireAccountAccess(caller)
            val account = accounts.find(userId)
            val deletedAt = account?.deletedAt ?: throw NotFoundException("erasure_not_found")
            val confirmed = accounts.confirmations(userId).associate { it.service to it.confirmedAt }
            return ErasureStatus(userId, deletedAt, expected.names.map { ServiceErasure(it, confirmed[it]) })
                .also { audit.record(caller.id, ACTION, userId, "ok") }
        } catch (e: ProblemException) {
            audit.record(caller.id, ACTION, userId, "refused:${e.code}")
            throw e
        }
    }

    private companion object {
        const val ACTION = "user.erasure_status"
        const val MAX_SERVICE_NAME = 64
    }
}
