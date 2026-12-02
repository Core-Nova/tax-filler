package bg.taxfiller.filing.service

import bg.taxfiller.filing.CaseRepository
import bg.taxfiller.filing.EngineClient
import bg.taxfiller.filing.EngineUnavailableException
import bg.taxfiller.filing.TaxCase
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.StoredComputation
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.filing.repository.PackStamp
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * The computation of a case: asks tax-engine and keeps the result for the case version it was computed from.
 * A stored result is returned only while the case is still at that version; a changed answer, item or detail
 * bumps the version, so an older result is never shown.
 */
@Service
class ComputationService(
    private val access: CaseAccessService,
    private val cases: CaseRepository,
    private val builder: CaseInputBuilder,
    private val engine: EngineClient,
    private val computations: ComputationRepository,
    private val events: CaseEventRecorder,
) {
    fun latest(
        id: UUID,
        principal: Principal,
        bearerToken: String,
    ): StoredComputation {
        val case = access.authorize(id, principal, Permission.CASE_READ)
        events.delegateRead(case, principal, DataCategory.COMPUTATION)
        return forCase(case, bearerToken, UUID.fromString(principal.auditActor))
    }

    /** The result for the case's current version: the stored one, or a fresh one from the engine. */
    fun forCase(
        case: TaxCase,
        bearerToken: String,
        actor: UUID,
    ): StoredComputation {
        var current = case
        repeat(ATTEMPTS) {
            computations.find(current.id, current.version)?.let { return it }
            val input = builder.build(current)
            val fresh = cases.find(current.id) ?: throw NotFoundException("case_not_found")
            // data read while the version stayed the same belongs to that version; otherwise read again
            if (fresh.version == current.version) return compute(current, input, bearerToken, actor)
            current = fresh
        }
        throw ConflictException("case_changed", "Someone else changed this return")
    }

    private fun compute(
        case: TaxCase,
        input: EngineCaseInput,
        bearerToken: String,
        actor: UUID,
    ): StoredComputation {
        val result =
            try {
                engine.compute(case.taxYear, input, bearerToken)
            } catch (_: EngineUnavailableException) {
                throw engineUnavailable()
            }
        val pack = result["packVersion"]?.takeIf { !it.isNull }?.asText() ?: case.rulePackVersion ?: "unknown"
        val checksum = result["packChecksum"]?.takeIf { !it.isNull }?.asText()
        return computations.save(case.id, case.version, PackStamp(pack, checksum), result, actor)
    }

    private companion object {
        const val ATTEMPTS = 3
    }
}

/** 503 `engine_unavailable`: tax-engine could not answer; nothing is stored and the call can be repeated. */
internal fun engineUnavailable() =
    ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "engine_unavailable", "The calculation is not available right now")
