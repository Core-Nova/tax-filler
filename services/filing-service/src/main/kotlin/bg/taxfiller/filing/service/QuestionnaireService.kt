package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.model.BlockProgress
import bg.taxfiller.filing.model.CaseProgress
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.LocalTexts
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.FirmCaseRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.time.Clock

/**
 * The questionnaire of a firm's client (AF57, flag `portal.questionnaire`): its progress by block, as tax-engine computes
 * it from the stored answers (a pure read: nothing is marked obsolete or stored), and her submit to the firm, which needs
 * every required question answered (409 `case_not_complete`) and is refused once the answers are locked. After a submit
 * she may still change answers until the lock; the firm reads `submittedAt` from the progress.
 */
@Service
class QuestionnaireService(
    private val cases: CaseRepository,
    private val firmCases: FirmCaseRepository,
    private val engine: EngineClient,
    private val lock: AnswerLock,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    fun progress(
        case: TaxCase,
        bearerToken: String,
    ): CaseProgress {
        requireOn(case)
        val step = step(case, bearerToken)
        val blocks =
            step["blocks"]?.map { BlockProgress(it["key"].asText(), LocalTexts.of(it["title"]), it["state"].asText()) }.orEmpty()
        return CaseProgress(
            blocks = blocks,
            answered = step["progress"]?.get("answered")?.asInt() ?: 0,
            total = step["progress"]?.get("total")?.asInt() ?: 0,
            complete = step["done"]?.asBoolean() ?: false,
            submittedAt = case.submittedAt,
            lockReason = lock.reasonFor(case),
        )
    }

    /** Her submit to the firm, in person (decided by the controller's `@Requires`); returns the case as it now is. */
    fun submit(
        case: TaxCase,
        principal: Principal,
        bearerToken: String,
    ): TaxCase {
        requireOn(case)
        if (principal.isDelegated) throw ProblemException(HttpStatus.FORBIDDEN, "owner_in_person_required", "Not allowed")
        lock.reasonFor(case)?.let { throw AnswerLock.locked(it) }
        if (step(case, bearerToken)["done"]?.asBoolean() != true) {
            throw ProblemException(HttpStatus.CONFLICT, "case_not_complete", "Some questions still need an answer")
        }
        firmCases.markSubmitted(case.id, clock.instant())
        return cases.find(case.id)!!
    }

    /** The engine's step for the stored answers, without those it reports obsolete (read only, as for a read-only caller). */
    private fun step(
        case: TaxCase,
        bearerToken: String,
    ): JsonNode {
        val answers = cases.answers(case.id)
        val first = engine.next(case.jurisdiction, answers, bearerToken)
        val obsolete = first["obsolete"]?.map { it.asText() }.orEmpty()
        if (obsolete.isEmpty()) return first
        return engine.next(case.jurisdiction, answers - obsolete.toSet(), bearerToken)
    }

    /** A firm's client's case with the flag on for its taxpayer; anything else is 404, as if the route did not exist. */
    private fun requireOn(case: TaxCase) {
        if (!case.isFirmClient || !flags.enabled(FeatureFlags.QUESTIONNAIRE, case.taxpayerId.toString())) {
            throw ProblemException(HttpStatus.NOT_FOUND, "not_found", "Not found")
        }
    }
}
