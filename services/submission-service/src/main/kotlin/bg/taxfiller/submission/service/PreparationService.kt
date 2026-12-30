package bg.taxfiller.submission.service

import bg.taxfiller.security.Principal
import bg.taxfiller.submission.mapper.PreparationMapper
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.model.PrepareCommand
import bg.taxfiller.submission.model.PrepareOutcome
import bg.taxfiller.submission.repository.PreparationRepository
import bg.taxfiller.web.ConflictException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Prepares a return: checks the preconditions and stores the immutable snapshot of what filing-service reported
 * ([PreparationFormService] renders the PDF from it). Never calculates or changes a value, never logs snapshot content.
 */
@Service
class PreparationService(
    private val preconditions: PreconditionService,
    private val repository: PreparationRepository,
    private val store: PreparationStore,
    private val mapper: PreparationMapper,
    private val access: PreparationAccess,
    private val factory: PreparationFactory,
) {
    private val log = LoggerFactory.getLogger(PreparationService::class.java)

    fun prepare(
        principal: Principal,
        bearerToken: String,
        command: PrepareCommand,
    ): PrepareOutcome {
        existing(principal, command)?.let { return PrepareOutcome(it, false) }
        val verified = preconditions.verify(principal, bearerToken, command.caseId, command.caseVersion)
        val preparation = factory.create(principal, verified)
        if (store.add(mapper.toEntity(preparation, command.idempotencyKey))) {
            // TODO: publish case.prepared once the outbox exists (contracts/asyncapi/events.yaml reserves it).
            log.info("preparation {} stored for case {} version {}", preparation.id, preparation.caseId, preparation.caseVersion)
            return PrepareOutcome(preparation, true)
        }
        // another request stored the same case and version, or the key, in between
        val winner = existing(principal, command) ?: throw reusedKey()
        return PrepareOutcome(winner, false)
    }

    fun get(
        principal: Principal,
        id: UUID,
    ): Preparation {
        val entity = repository.find(id) ?: access.missing(principal, id, "preparation_not_found")
        return access.check(principal, mapper.toModel(entity), "preparation_not_found")
    }

    fun list(
        principal: Principal,
        bearerToken: String,
        caseId: UUID,
    ): List<Preparation> {
        val all = repository.listForCase(caseId).map(mapper::toModel)
        if (all.isEmpty()) {
            // no preparation yet: the caller still must be allowed to see the case
            preconditions.visibleCase(principal, bearerToken, caseId)
            return emptyList()
        }
        return all.map { access.check(principal, it, "case_not_found") }
    }

    /** The preparation already stored for this case and version (when the caller may see it), or null. */
    private fun existing(
        principal: Principal,
        command: PrepareCommand,
    ): Preparation? {
        val sameVersion = repository.findByCaseVersion(command.caseId, command.caseVersion)
        if (sameVersion != null) return access.check(principal, mapper.toModel(sameVersion), "case_not_found")
        val key = command.idempotencyKey ?: return null
        if (repository.findByKey(access.subject(principal), key) != null) throw reusedKey()
        return null
    }

    private fun reusedKey() = ConflictException("idempotency_key_reused", "This Idempotency-Key was used for another request")
}
