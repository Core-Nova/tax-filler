package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.LinkCaseView
import bg.taxfiller.filing.model.LinkClaims
import bg.taxfiller.filing.model.LinkDecision
import bg.taxfiller.filing.model.LinkDecisionKind
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.filing.repository.LinkDecisionRepository
import bg.taxfiller.security.authz.AuditOutcome
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DecisionAudit
import bg.taxfiller.security.authz.DecisionInput
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.RelationshipKind
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.AuditUnavailableException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.RequestTraceSource
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock

/** What a link decision writes besides the case row: the decision table, the events and the computation read. */
data class LinkDecisionStores(
    val decisions: LinkDecisionRepository,
    val computations: ComputationRepository,
    val events: CaseEventRecorder,
)

/**
 * The managed client's approval through a one-time link (AC07, flag `accountant.client_approval_link`, targeted on the
 * taxpayer; off: 404). The approval token ([LinkClaims]) is the client's proof (the mailbox twice: the link and the code);
 * it is checked against the case **here**, every time: the case must be the token's taxpayer's, held by the token's
 * workspace, in `awaiting_client_approval` at exactly the bound version. Any data change bumps the version, so a link of
 * a changed preparation is 410 `approval_link_revoked`; a link that already decided is 410 `approval_link_used` (the
 * primary key of `link_decision`, under the case row lock). Approving is the taxpayer's approval (`approved_by` = the
 * taxpayer, `case.approved` with the taxpayer as actor), declining is the send-back with the reason as the status note;
 * the decision record names the link as actor (`link:<id>`, bundle `approval_link`) and a lost record refuses. After the
 * approval the return goes on as any approved one (marked filed by the taxpayer; a change voids it).
 */
@Service
class ApprovalLinkCaseService(
    private val cases: CaseRepository,
    private val stores: LinkDecisionStores,
    private val audit: DecisionAudit,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ApprovalLinkCaseService::class.java)

    /** Not read-only: the decision record joins the transaction (outbox). */
    @Transactional
    fun view(claims: LinkClaims): LinkCaseView {
        requireOn(claims)
        if (stores.decisions.exists(claims.linkId)) throw used()
        val case = requireBound(cases.find(claims.caseId), claims)
        record(claims, case, Permission.CASE_READ, failClosed = false)
        return LinkCaseView(case, stores.computations.find(case.id, case.version), claims.preparationId)
    }

    @Transactional
    fun decide(
        claims: LinkClaims,
        decision: LinkDecision,
    ): TaxCase {
        requireOn(claims)
        val note = reasonOf(decision)
        val locked = cases.lockForUpdate(claims.caseId)
        if (stores.decisions.exists(claims.linkId)) throw used()
        val case = requireBound(locked, claims)
        val to = if (decision.kind == LinkDecisionKind.APPROVE) CaseStatus.APPROVED else CaseStatus.IN_PROGRESS
        val now = clock.instant()
        if (!stores.decisions.insert(claims, decision.kind, now)) throw used()
        if (!cases.setStatus(case.id, CaseStatus.AWAITING_CLIENT_APPROVAL, to, note)) throw revoked()
        record(claims, case, Permission.FILING_APPROVE, failClosed = true)
        val actor = claims.taxpayerId
        stores.events.statusChanged(case, CaseStatus.AWAITING_CLIENT_APPROVAL, to, case.version, actor)
        cases.recordStatus(case.id, CaseStatus.AWAITING_CLIENT_APPROVAL, to, case.version, actor)
        stores.events.approvalStep(case, to, case.version, actor)
        cases.markApproval(case.id, to, actor, now)
        log.info("link decision link={} case={} decision={}", claims.linkId, case.id, decision.kind.wire)
        return cases.find(case.id)!!
    }

    private fun requireOn(claims: LinkClaims) {
        if (!flags.enabled(FeatureFlags.CLIENT_APPROVAL_LINK, claims.taxpayerId.toString())) throw NotFoundException()
    }

    /** The case the link is bound to, unchanged since; a case of someone else is 404, a changed one 410. */
    private fun requireBound(
        case: TaxCase?,
        claims: LinkClaims,
    ): TaxCase {
        if (case == null || case.taxpayerId != claims.taxpayerId || case.workspaceId != claims.workspaceId) {
            throw NotFoundException(CaseResources.CASE_NOT_FOUND)
        }
        val waiting = CaseStatus.fromWire(case.status) == CaseStatus.AWAITING_CLIENT_APPROVAL
        if (!waiting || case.version != claims.caseVersion) throw revoked()
        return case
    }

    /** A decline needs the client's reason (at most [LinkDecision.REASON_MAX] characters); an approval takes none. */
    private fun reasonOf(decision: LinkDecision): String? {
        val reason = decision.reason?.trim()?.takeIf { it.isNotEmpty() }
        if (decision.kind == LinkDecisionKind.APPROVE) {
            if (reason != null) throw invalid("a reason goes only with declining")
            return null
        }
        if (reason == null) throw invalid("declining needs a reason")
        if (reason.length > LinkDecision.REASON_MAX) throw invalid("reason longer than ${LinkDecision.REASON_MAX} characters")
        return reason
    }

    /** The decision record: the taxpayer's own record, the link as actor (`act = link`), bundle `approval_link`. */
    private fun record(
        claims: LinkClaims,
        case: TaxCase,
        permission: Permission,
        failClosed: Boolean,
    ) {
        val subject = Subject.Person(sub = claims.taxpayerId.toString(), actor = claims.actor, amr = claims.amr)
        val resource = CaseResources.of(case, CaseResources.CASE_STATUS, tenancy = true)
        val input = DecisionInput(subject, permission, resource, Decision.Allow(RelationshipKind.OWNER, BUNDLE))
        val outcome = audit.audit(input, RequestTraceSource.MDC_TRACE.current())
        if (failClosed && (outcome == AuditOutcome.LOST || outcome == AuditOutcome.UNAVAILABLE)) throw AuditUnavailableException()
    }

    private fun used() = ProblemException(HttpStatus.GONE, LINK_USED, "This link was already used")

    private fun revoked() = ProblemException(HttpStatus.GONE, LINK_REVOKED, "The return changed since the link was sent")

    private fun invalid(detail: String) = ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Invalid decision", detail)

    companion object {
        const val LINK_USED = "approval_link_used"
        const val LINK_REVOKED = "approval_link_revoked"
        const val BUNDLE = "approval_link"
    }
}
