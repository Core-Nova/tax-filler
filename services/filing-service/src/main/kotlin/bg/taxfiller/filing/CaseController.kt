package bg.taxfiller.filing

import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.ReadOnlyCallers
import bg.taxfiller.filing.model.SavedOutcome
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.AuthorizedRecord
import bg.taxfiller.security.authz.DecidedInService
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

data class CreateCaseRequest(
    val taxYear: Int,
)

data class CaseResponse(
    val id: UUID,
    val taxYear: Int,
    val currency: String,
    val status: String,
    val version: Int,
    /** Where the interview ended in a stop screen (reason, deciding question, pack version); null while questions are open. */
    val outcome: SavedOutcome? = null,
    /** Whose case it is (token `sub` of the owner), so a service holding the caller's token can decide on it. */
    val taxpayerId: UUID? = null,
    /** Why the client sent the return back (PV11), until the next status change; null otherwise. */
    val statusNote: String? = null,
    /** Who sent the return to the client (actor id: the accountant, or the owner) and when (N07); null otherwise. */
    val preparedBy: UUID? = null,
    val preparedAt: java.time.Instant? = null,
    /** Who approved it (the client's `sub`) and when (N07); cleared by any change to the case. */
    val approvedBy: UUID? = null,
    val approvedAt: java.time.Instant? = null,
    /** `original`, or `corrective` for a correction of a filed return (PV20). */
    val kind: String = TaxCase.KIND_ORIGINAL,
    /** The filed case a correction corrects and its frozen version (PV20); null for an original. */
    val originalCaseId: UUID? = null,
    val originalVersion: Int? = null,
    /** Who marked the return filed (the taxpayer's `sub`) and when (PV20); null until then. */
    val filedBy: UUID? = null,
    val filedAt: java.time.Instant? = null,
) {
    companion object {
        fun of(case: TaxCase) =
            CaseResponse(
                case.id,
                case.taxYear,
                case.currency,
                case.status,
                case.version,
                case.outcome,
                case.taxpayerId,
                case.statusNote,
                case.prepared?.by,
                case.prepared?.at,
                case.approval?.by,
                case.approval?.at,
                case.kind,
                case.originalCaseId,
                case.originalVersion,
                case.filed?.by,
                case.filed?.at,
            )
    }
}

data class AnswerRequest(
    val value: Any?,
)

data class InterviewResponse(
    val case: CaseResponse,
    /** The engine's step: question, progress, blocks, done. */
    val step: JsonNode,
    /** The stored answer to the question being asked, when the user is revisiting it. */
    val currentValue: Any?,
    val answers: Map<String, Any?>,
)

/** `GET /cases/{id}/answers`: the case and its stored answers by question key. */
data class StoredAnswersResponse(
    val case: CaseResponse,
    val answers: Map<String, Any?>,
)

@RestController
class CaseController(
    private val cases: CaseRepository,
    private val engine: EngineClient,
    private val props: FilingProperties,
    private val usage: CaseUsageEvents,
    private val events: CaseEventRecorder,
    private val guard: PermissionGuard,
) {
    /** Opening a case is the taxpayer's own act (`case.manage` is in-person): a delegate is refused. */
    @PostMapping("/cases")
    @Requires("case.manage", resource = ResourceTypes.SELF)
    fun create(
        @RequestBody body: CreateCaseRequest,
        principal: Principal,
        request: HttpServletRequest,
    ): ResponseEntity<CaseResponse> {
        if (body.taxYear !in props.supportedYears) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "tax_year_not_supported", "This tax year is not supported")
        }
        val owner = UUID.fromString(principal.subject)
        val case = cases.currentOf(owner, body.taxYear) ?: cases.findOrCreate(owner, body.taxYear, packCurrency(body.taxYear, request))
        return ResponseEntity.ok(case.toResponse())
    }

    /** The currency of a new case is its pack's (CY06): asked of tax-engine only when the case does not exist yet. */
    private fun packCurrency(
        taxYear: Int,
        request: HttpServletRequest,
    ): String =
        try {
            engine.currency(EngineJurisdiction(props.country, taxYear), request.bearer())
        } catch (_: EngineUnavailableException) {
            // the same answer as service.engineUnavailable(): the call can be repeated, nothing was stored
            throw ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "engine_unavailable", "The calculation is not available right now")
        }

    /**
     * The caller's cases; a delegate sees the years granted. A break-glass token (PV13b) lists the cases of the user it
     * was opened for (`bg.sub`), each still decided by the shared decision function (`breakGlass` condition), so staff
     * without one get nothing.
     */
    @GetMapping("/cases")
    @DecidedInService("case.read", reason = "a list: each case is decided on its own, a delegate sees its granted years")
    fun list(principal: Principal): List<CaseResponse> {
        val owner = principal.breakGlass?.subject ?: principal.subject
        val ownerId = runCatching { UUID.fromString(owner) }.getOrNull() ?: return emptyList()
        val all = cases.listFor(ownerId)
        // a delegate sees only the years the client granted
        return all.filter { guard.allows(principal, Permission.CASE_READ, CaseResources.of(it)) }.map { it.toResponse() }
    }

    @GetMapping("/cases/{id}")
    @Requires("case.read", resource = CaseResources.CASE)
    fun get(
        @AuthorizedRecord case: TaxCase,
    ): CaseResponse = case.toResponse()

    @GetMapping("/cases/{id}/interview")
    @Requires("case.read", resource = CaseResources.CASE)
    @Transactional
    fun interview(
        @AuthorizedRecord case: TaxCase,
        principal: Principal,
        request: HttpServletRequest,
        @RequestParam(name = "at", required = false) at: String?,
        @RequestParam(name = "view", required = false) view: String?,
    ): InterviewResponse {
        events.delegateRead(case, principal, DataCategory.ANSWERS)
        // an invalid `at` is ignored, as the engine ignores an unknown one
        return step(
            case,
            request.bearer(),
            UUID.fromString(principal.auditActor).takeIf { ReadOnlyCallers.mayTidy(principal, case) },
            at?.takeIf { KEY.matches(it) },
            view.takeIf {
                it ==
                    VIEW_BLOCK
            },
        )
    }

    /**
     * The stored answers, a pure read (PV13b): no engine call, nothing marked obsolete, no version or outcome change.
     * Answers marked obsolete are not listed, as in the interview.
     */
    @GetMapping("/cases/{id}/answers")
    @Requires("case.read", resource = CaseResources.CASE)
    fun answers(
        @AuthorizedRecord case: TaxCase,
        principal: Principal,
    ): StoredAnswersResponse {
        events.delegateRead(case, principal, DataCategory.ANSWERS)
        return StoredAnswersResponse(case.toResponse(), cases.answers(case.id))
    }

    @PutMapping("/cases/{id}/answers/{key}")
    @Requires("case.write", resource = CaseResources.CASE)
    @Transactional
    fun answer(
        @AuthorizedRecord case: TaxCase,
        @PathVariable key: String,
        @RequestBody body: AnswerRequest,
        principal: Principal,
        request: HttpServletRequest,
    ): InterviewResponse {
        if (!KEY.matches(key)) throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_question", "Unknown question")
        val token = request.bearer()

        val problem = engine.validate(case.jurisdiction, key, body.value, token)
        if (problem != null) throw ProblemException(HttpStatus.BAD_REQUEST, problem, "The answer is not valid")

        val expected = request.getHeader("If-Match")?.trim('"')?.toIntOrNull()
        cases.saveAnswer(case.id, key, body.value!!, UUID.fromString(principal.auditActor), expected, null)
            ?: throw ConflictException("case_changed", "Someone else changed this return")
        if (cases.claimFirst(case.id, UsageMarker.FIRST_ANSWER)) usage.answered(case)

        return step(
            cases.find(case.id)!!,
            token,
            UUID.fromString(principal.auditActor),
            view =
                request.getParameter("view").takeIf {
                    it ==
                        VIEW_BLOCK
                },
        )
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
    ): InterviewResponse {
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
            case = case.copy(rulePackVersion = packVersion)
        }
        if (tidy) case = withSavedOutcome(case, step)
        withPageValues(step, answers)
        val currentKey = step["question"]?.takeIf { !it.isNull }?.get("key")?.asText()
        return InterviewResponse(case.toResponse(), step, currentKey?.let { answers[it] }, answers)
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

    private fun HttpServletRequest.bearer(): String = getHeader("Authorization").substring(7).trim()

    private fun TaxCase.toResponse() = CaseResponse.of(this)

    companion object {
        private const val VIEW_BLOCK = "block"
        private val mapper = ObjectMapper()
        private val KEY = Regex("^[A-Za-z0-9_]{1,40}$")
    }
}
