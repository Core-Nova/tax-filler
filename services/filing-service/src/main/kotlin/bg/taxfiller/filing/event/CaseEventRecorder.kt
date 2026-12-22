package bg.taxfiller.filing.event

import bg.taxfiller.filing.model.CaseAnswersChanged
import bg.taxfiller.filing.model.CaseApprovalStep
import bg.taxfiller.filing.model.CaseDataAccessed
import bg.taxfiller.filing.model.CaseDocumentsRequested
import bg.taxfiller.filing.model.CaseEventSubjects
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CaseStatusChanged
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.FirmCaseCreated
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.WorkspaceCaseCreated
import bg.taxfiller.filing.repository.OutboxRepository
import bg.taxfiller.messaging.CaseEvent
import bg.taxfiller.security.Principal
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.util.UUID

/**
 * Records the events a change announces. Every method writes an outbox row in the caller's transaction;
 * nothing is published here (the relay does that), so a rolled-back change announces nothing.
 */
interface CaseEventRecorder {
    fun created(case: TaxCase)

    fun statusChanged(
        case: TaxCase,
        from: CaseStatus,
        to: CaseStatus,
        version: Int,
        actor: UUID,
    )

    /**
     * The approval steps (PV11), besides `case.status_changed`: `case.awaiting_approval` when the case went to the
     * client, `case.approved` when the client approved; nothing for any other status.
     */
    fun approvalStep(
        case: TaxCase,
        to: CaseStatus,
        version: Int,
        actor: UUID,
    )

    /** N12: a delegate asked the client for [itemCount] documents in request [requestId]; ids and the count only. */
    fun documentsRequested(
        case: TaxCase,
        requestId: UUID,
        itemCount: Int,
        actor: UUID,
    )

    /** AF58: an answer of a firm's client's case was saved; nothing for any other case. */
    fun answersChanged(case: TaxCase)

    /** Only a delegate's read is recorded (token with `act`); the owner reading their own case records nothing. */
    fun delegateRead(
        case: TaxCase,
        principal: Principal,
        category: DataCategory,
    )
}

class OutboxCaseEventRecorder(
    private val outbox: OutboxRepository,
    private val json: ObjectMapper,
    private val clock: Clock,
) : CaseEventRecorder {
    override fun created(case: TaxCase) {
        val id = UUID.randomUUID()
        val workspace = case.workspaceId
        val firm = case.firmId
        val firmClient = case.firmClientId
        val payload =
            when {
                firm != null && firmClient != null ->
                    FirmCaseCreated(id, clock.instant(), case.id, case.taxYear, case.taxpayerId, firm, firmClient)
                workspace != null -> WorkspaceCaseCreated(id, clock.instant(), case.id, case.taxYear, workspace, case.taxpayerId)
                else -> CaseEvent(id, clock.instant(), case.id, case.taxYear)
            }
        add(id, CaseEventSubjects.CREATED, payload)
    }

    override fun statusChanged(
        case: TaxCase,
        from: CaseStatus,
        to: CaseStatus,
        version: Int,
        actor: UUID,
    ) {
        val id = UUID.randomUUID()
        add(
            id,
            CaseEventSubjects.STATUS_CHANGED,
            CaseStatusChanged(id, clock.instant(), case.id, case.taxYear, from.wire, to.wire, version, actor, case.firmId),
        )
    }

    override fun approvalStep(
        case: TaxCase,
        to: CaseStatus,
        version: Int,
        actor: UUID,
    ) {
        val subject = APPROVAL_SUBJECTS[to] ?: return
        val id = UUID.randomUUID()
        add(id, subject, CaseApprovalStep(id, clock.instant(), case.id, case.taxYear, case.taxpayerId, version, actor, case.firmId))
    }

    override fun documentsRequested(
        case: TaxCase,
        requestId: UUID,
        itemCount: Int,
        actor: UUID,
    ) {
        val id = UUID.randomUUID()
        add(
            id,
            CaseEventSubjects.DOCUMENTS_REQUESTED,
            CaseDocumentsRequested(id, clock.instant(), case.id, case.taxYear, case.taxpayerId, requestId, itemCount, actor),
        )
    }

    override fun answersChanged(case: TaxCase) {
        val firm = case.firmId ?: return
        val id = UUID.randomUUID()
        add(id, CaseEventSubjects.ANSWERS_CHANGED, CaseAnswersChanged(id, clock.instant(), case.id, case.taxYear, firm, case.firmClientId))
    }

    override fun delegateRead(
        case: TaxCase,
        principal: Principal,
        category: DataCategory,
    ) {
        if (!principal.isDelegated) return
        val id = UUID.randomUUID()
        val actor = UUID.fromString(principal.auditActor)
        add(
            id,
            CaseEventSubjects.DATA_ACCESSED,
            CaseDataAccessed(id, clock.instant(), case.id, case.taxYear, case.taxpayerId, actor, category.wire),
        )
    }

    private fun add(
        id: UUID,
        subject: String,
        payload: Any,
    ) = outbox.add(id, subject, json.writeValueAsString(payload), clock.instant())

    private companion object {
        val APPROVAL_SUBJECTS: Map<CaseStatus, String> =
            mapOf(
                CaseStatus.AWAITING_CLIENT_APPROVAL to CaseEventSubjects.AWAITING_APPROVAL,
                CaseStatus.APPROVED to CaseEventSubjects.APPROVED,
            )
    }
}
