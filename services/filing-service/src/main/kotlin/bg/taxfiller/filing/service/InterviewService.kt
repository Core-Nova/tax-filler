package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.event.CaseUsageEvents
import bg.taxfiller.filing.model.AnswerInput
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.HealthDataGate
import bg.taxfiller.filing.model.InterviewStep
import bg.taxfiller.filing.model.ReadOnlyCallers
import bg.taxfiller.filing.model.SavedOutcome
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.UsageMarker
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * The interview of a case: the caller's cases, the next step from tax-engine, the stored answers and saving one. A step
 * read by the owner or a writer also tidies the case (obsolete answers, saved outcome, pack version); see [step].
 */
@Service
@Suppress("LongParameterList") // constructor injection of the collaborators of the interview
class InterviewService(
    private val cases: CaseRepository,
    private val engine: EngineClient,
    private val usage: CaseUsageEvents,
    private val events: CaseEventRecorder,
    private val guard: PermissionGuard,
    private val flags: FeatureFlags,
    private val health: HealthDataGate,
    private val lock: AnswerLock,
) {
    /**
     * The caller's cases; a delegate sees the years granted. A break-glass token (PV13b) lists the cases of the user it
     * was opened for (`bg.sub`), each still decided by the shared decision function (`breakGlass` condition), so staff
     * without one get nothing.
     */
    fun list(principal: Principal): List<TaxCase> {
        val owner = principal.breakGlass?.subject ?: principal.subject
        val ownerId = runCatching { UUID.fromString(owner) }.getOrNull() ?: return emptyList()
        // a delegate sees only the years the client granted
        return cases
            .listFor(ownerId)
            .filter { guard.allows(principal, Permission.CASE_READ, CaseResources.of(it, CaseResources.CASE, flags)) }
    }

    /** The current step of [case]; [at] (a question key) and [view] are passed to the engine. */
    @Transactional
    fun interview(
        case: TaxCase,
        principal: Principal,
        bearerToken: String,
        at: String?,
        view: String?,
    ): InterviewStep {
        events.delegateRead(case, principal, DataCategory.ANSWERS)
        val tidyAs = UUID.fromString(principal.auditActor).takeIf { ReadOnlyCallers.mayTidy(principal, case) }
        return step(case, bearerToken, tidyAs, at, view)
    }

    /**
     * The stored answers, a pure read (PV13b): no engine call, nothing marked obsolete, no version or outcome change.
     * Answers marked obsolete are not listed, as in the interview.
     */
    fun answers(
        case: TaxCase,
        principal: Principal,
    ): Map<String, Any?> {
        events.delegateRead(case, principal, DataCategory.ANSWERS)
        return cases.answers(case.id)
    }

    /**
     * Checks the answer with the engine (400 with the engine's code), refuses a health answer without the taxpayer's
     * `health_data` consent (403 `health_consent_required`, V13), stores it (409 `case_changed` when the expected version
     * is stale), announces the case's first answer once, and returns the next step. On a firm's client's case her own
     * write is refused once the return went to her for approval (409 `answers_locked`, AF57, [AnswerLock]), and every
     * saved answer writes `case.answers_changed` (AF58, flag `portal.questionnaire`) for work-service's document sync.
     */
    @Transactional
    fun answer(
        case: TaxCase,
        input: AnswerInput,
        principal: Principal,
        bearerToken: String,
    ): InterviewStep {
        lock.checkOwnerWrite(case, principal)
        val problem = engine.validate(case.jurisdiction, input.key, input.value, bearerToken)
        if (problem != null) throw ProblemException(HttpStatus.BAD_REQUEST, problem, "The answer is not valid")
        health.checkAnswer(case, input.key, input.value)

        val actor = UUID.fromString(principal.auditActor)
        cases.saveAnswer(case.id, input.key, input.value!!, actor, input.expectedVersion)
            ?: throw ConflictException("case_changed", "Someone else changed this return")
        if (cases.claimFirst(case.id, UsageMarker.FIRST_ANSWER)) usage.answered(case)
        if (case.isFirmClient && flags.enabled(FeatureFlags.QUESTIONNAIRE, case.taxpayerId.toString())) events.answersChanged(case)

        return step(cases.find(case.id)!!, bearerToken, actor, view = input.view)
    }

    /**
     * Asks the engine what comes next. When [tidyAs] names the actor (the owner in person or a writer, never a
     * break-glass or read-only token, PV13b) the read also tidies: stored answers that no longer apply are marked
     * obsolete (PV17: kept, not sent to the engine), the saved outcome follows the step, and the stored pack version
     * moves up to the engine's (QX04; the answers stay). Without it the step is computed the same way, nothing is
     * written. Answers to questions the pack no longer has are kept in storage and ignored by the engine.
     */
    private fun step(
        initial: TaxCase,
        token: String,
        tidyAs: UUID?,
        at: String? = null,
        view: String? = null,
    ): InterviewStep {
        val tidy = tidyAs != null
        var case = initial
        var answers = cases.answers(case.id)
        var step = engine.next(case.jurisdiction, answers, token, at, view)
        val obsolete = step["obsolete"]?.map { it.asText() } ?: emptyList()
        if (obsolete.isNotEmpty()) {
            // a read-only caller sees the step without them; only the owner or a writer stores the change
            if (tidyAs != null) cases.markAnswersObsolete(case.id, obsolete, tidyAs)
            answers = answers - obsolete.toSet()
            step = engine.next(case.jurisdiction, answers, token, at, view)
        }
        val packVersion = step["packVersion"]?.takeIf { !it.isNull }?.asText()
        if (tidy && packVersion != null && packVersion != case.rulePackVersion) {
            cases.setRulePackVersion(case.id, packVersion)
            // a case without a pin (from before CY09) is pinned to this version (CaseRepository.setRulePackVersion)
            case = case.copy(rulePackVersion = packVersion, packVersion = case.packVersion ?: packVersion)
        }
        if (tidy) case = withSavedOutcome(case, step)
        withPageValues(step, answers)
        val currentKey = step["question"]?.takeIf { !it.isNull }?.get("key")?.asText()
        return InterviewStep(case, step, currentKey?.let { answers[it] }, answers)
    }

    /**
     * Keeps the case's saved outcome in line with the step. The engine evaluates outcomes only when no question is
     * shown: then the step's outcome (or none) is the truth. While a question is shown the interview is over only
     * when it was reached by `at` after the last answer (done), and the saved outcome stays; if a question is
     * still unanswered the outcome is gone and is cleared.
     */
    private fun withSavedOutcome(
        case: TaxCase,
        step: JsonNode,
    ): TaxCase {
        val shown = step["question"]?.takeIf { !it.isNull }
        val done = step["done"]?.asBoolean() ?: false
        if (shown != null && done) return case
        val saved = if (shown == null) savedOutcomeOf(step) else null
        if (saved == case.outcome) return case
        cases.setOutcome(case.id, saved)
        return case.copy(outcome = saved)
    }

    private fun savedOutcomeOf(step: JsonNode): SavedOutcome? {
        val outcome = step["outcome"]?.takeIf { !it.isNull } ?: return null
        val text = { n: JsonNode?, field: String -> n?.get(field)?.takeIf { !it.isNull }?.asText() }
        return SavedOutcome(
            key = outcome["key"].asText(),
            reason = text(outcome, "reason") ?: return null,
            questionKey = text(step, "outcomeQuestion"),
            packVersion = text(step, "packVersion"),
        )
    }

    /** With `view=block` the engine sends the page's questions; the stored answer of each goes next to them as `values`. */
    private fun withPageValues(
        step: JsonNode,
        answers: Map<String, Any?>,
    ) {
        val page = step["page"] as? ObjectNode ?: return
        val values = page.putObject("values")
        page["questions"]?.forEach { q ->
            val key = q["key"].asText()
            answers[key]?.let { values.set<JsonNode>(key, mapper.valueToTree(it)) }
        }
    }

    private companion object {
        val mapper = ObjectMapper()
    }
}
