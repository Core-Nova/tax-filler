package bg.taxfiller.filing.service

import bg.taxfiller.filing.entity.CaseHistoryRow
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.ActorRole
import bg.taxfiller.filing.model.CaseHistoryEvent
import bg.taxfiller.filing.model.CaseTimeline
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.HistoryChange
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.model.RestoreOutcome
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.TimelineEntry
import bg.taxfiller.filing.model.VersionComparison
import bg.taxfiller.filing.repository.CaseHistoryRepository
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * History, compare and restore of a case (PV19). The timeline carries no values; a comparison shows answers and form
 * rows to whoever may read the case (as the interview and the computation do, a delegate's read is announced); a
 * restore applies the answers of an earlier version again as one new version, through the same version bump as any
 * change (so a ready, prepared or approved case drops to `in_progress` and loses its approval marks). The history stays
 * append-only: a restore adds entries, it never removes one.
 */
@Service
class CaseVersionService(
    private val access: CaseAccessService,
    private val cases: CaseRepository,
    private val history: CaseHistoryRepository,
    private val computations: ComputationRepository,
    private val events: CaseEventRecorder,
    private val sealed: SealedHistoryValues,
) {
    /** The timeline of the case, oldest first; needs `case.read`. */
    fun timeline(
        caseId: UUID,
        principal: Principal,
    ): CaseTimeline {
        val case = access.authorize(caseId, principal, Permission.CASE_READ)
        val rows = history.forCase(caseId)
        val entries = rows.map { timelineEntry(it, case) }
        return CaseTimeline(case.version, isComplete(case, opened(rows)), entries)
    }

    /** Answers and form rows of versions [from] and [to] side by side; needs `case.read`. */
    @Transactional
    fun compare(
        caseId: UUID,
        from: Int,
        to: Int,
        principal: Principal,
    ): VersionComparison {
        val case = access.authorize(caseId, principal, Permission.CASE_READ)
        requireVersion(case, from)
        requireVersion(case, to)
        val events = opened(history.forCase(caseId))
        val answers = VersionDiffs.answerDiff(VersionDiffs.answersAt(events, from), VersionDiffs.answersAt(events, to))
        this.events.delegateRead(case, principal, DataCategory.ANSWERS)
        val before = computations.find(caseId, from)
        val after = computations.find(caseId, to)
        val missing = listOfNotNull(from.takeIf { before == null }, to.takeIf { after == null }).distinct()
        val rows =
            if (before != null && after != null) {
                this.events.delegateRead(case, principal, DataCategory.COMPUTATION)
                VersionDiffs.formRowDiff(before.result, after.result)
            } else {
                null
            }
        return VersionComparison(from, to, isComplete(case, events), answers, rows, missing)
    }

    /**
     * Applies the answers in force at [version] again as one new version; needs `case.write` (a delegate within the
     * grant may). [expectedVersion] is the caller's `If-Match`; without one the version read here is expected, so a
     * change that lands in between is a 409 `case_changed` and never half-restored.
     */
    @Transactional
    fun restore(
        caseId: UUID,
        version: Int,
        expectedVersion: Int?,
        principal: Principal,
    ): RestoreOutcome {
        val case = access.authorize(caseId, principal, Permission.CASE_WRITE)
        if (version !in 0 until case.version) throw versionNotFound()
        val events = opened(history.forCase(caseId))
        if (!isComplete(case, events)) {
            throw ConflictException("history_incomplete", "This return was started before its history was kept")
        }
        val target = VersionDiffs.answersAt(events, version)
        val diff = VersionDiffs.answerDiff(VersionDiffs.answersAt(events, case.version), target)
        if (diff.isEmpty()) throw ConflictException("nothing_to_restore", "That version has the same answers as now")
        val actor = UUID.fromString(principal.auditActor)
        val bumped =
            cases.bumpVersion(caseId, expectedVersion ?: case.version, actor)
                ?: throw ConflictException("case_changed", "Someone else changed this return")
        val restored = mapOf("fromVersion" to version, "changed" to diff.size)
        cases.recordHistory(HistoryChange(caseId, HistoryKind.VERSION_RESTORED, version.toString(), actor, bumped, null, restored))
        diff.filter { it.after != null }.forEach { cases.writeAnswer(caseId, it.key, it.after!!, actor, bumped) }
        cases.markAnswersObsolete(caseId, diff.filter { it.after == null }.map { it.key }, actor)
        return RestoreOutcome(cases.find(caseId)!!, version, diff.size)
    }

    private fun requireVersion(
        case: TaxCase,
        version: Int,
    ) {
        if (version !in 0..case.version) throw versionNotFound()
    }

    private fun versionNotFound() = ProblemException(HttpStatus.NOT_FOUND, "version_not_found", "The return has no such version")

    /** True when replaying the whole history gives exactly the answers stored now. */
    private fun isComplete(
        case: TaxCase,
        events: List<CaseHistoryEvent>,
    ): Boolean = VersionDiffs.answersAt(events, case.version) == sealed.tree(cases.answers(case.id))

    private fun opened(rows: List<CaseHistoryRow>): List<CaseHistoryEvent> = rows.map(sealed::open)

    private fun timelineEntry(
        row: CaseHistoryRow,
        case: TaxCase,
    ): TimelineEntry {
        val kind = HistoryKind.fromWire(row.kind)
        val role =
            ActorRole.fromWire(row.actorRole)
                ?: if (row.actorId == case.taxpayerId) ActorRole.OWNER else ActorRole.DELEGATE
        val status = if (kind == HistoryKind.STATUS_CHANGED) sealed.open(row) else null
        return TimelineEntry(
            seq = row.seq,
            kind = kind,
            at = row.occurredAt,
            caseVersion = row.caseVersion,
            subject = row.subject,
            actorRole = role,
            statusFrom = status?.old?.asText(),
            statusTo = status?.new?.asText(),
        )
    }
}
