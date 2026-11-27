package bg.taxfiller.submission.service

import bg.taxfiller.security.Principal
import bg.taxfiller.submission.mapper.PreparationMapper
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.model.PrepareCommand
import bg.taxfiller.submission.model.PrepareOutcome
import bg.taxfiller.submission.model.RenderedForm
import bg.taxfiller.submission.render.FormPdfRenderer
import bg.taxfiller.submission.render.RenderFailedException
import bg.taxfiller.submission.repository.PreparationRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Prepares a return: checks the preconditions, stores the immutable snapshot of what filing-service reported
 * and renders the PDF from it on request. Never calculates or changes a value, never logs snapshot content.
 */
@Service
class PreparationService(
    private val preconditions: PreconditionService,
    private val repository: PreparationRepository,
    private val mapper: PreparationMapper,
    private val access: PreparationAccess,
    private val factory: PreparationFactory,
    private val renderer: FormPdfRenderer,
    private val declarationSource: DeclarationSource,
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
        if (repository.insert(mapper.toEntity(preparation, command.idempotencyKey))) {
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
        val entity = repository.find(id) ?: throw NotFoundException("preparation_not_found")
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

    /**
     * The PDF of a preparation, laid out from the stored snapshot after checking the snapshot is intact. When the return
     * attaches forms 2005 or 2006, their sheets are pre-filled from filing-service's children, read with the caller's
     * own token on each download ([DeclarationSource]); so is the spouse and the repaired home's address of Appendix 10
     * when the return claims those reliefs. Nothing of them is stored or logged here.
     */
    fun form(
        principal: Principal,
        bearerToken: String,
        id: UUID,
    ): RenderedForm {
        val preparation = get(principal, id)
        if (!factory.isIntact(preparation)) {
            log.error("snapshot of preparation {} does not match its stored hash", preparation.id)
            throw renderFailed()
        }
        try {
            val declarations = declarationSource.forPreparation(preparation, bearerToken)
            val parties = declarationSource.reliefParties(preparation, bearerToken)
            return RenderedForm(renderer.render(preparation, declarations, parties), "form-2001-${preparation.taxYear}.pdf")
        } catch (e: RenderFailedException) {
            log.error("preparation {} could not be rendered: {}", preparation.id, e.cause?.javaClass?.simpleName)
            throw renderFailed()
        }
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
