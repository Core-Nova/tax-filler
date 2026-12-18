package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.AnswerDiffDto
import bg.taxfiller.filing.dto.CaseResponse
import bg.taxfiller.filing.dto.CaseTimelineDto
import bg.taxfiller.filing.dto.FormRowDiffDto
import bg.taxfiller.filing.dto.RestoreResponseDto
import bg.taxfiller.filing.dto.TimelineEntryDto
import bg.taxfiller.filing.dto.VersionComparisonDto
import bg.taxfiller.filing.model.CaseTimeline
import bg.taxfiller.filing.model.RestoreOutcome
import bg.taxfiller.filing.model.VersionComparison

/** History, compare and restore (PV19) between the model and the wire shape. */
object CaseVersionMapper {
    fun toDto(timeline: CaseTimeline) =
        CaseTimelineDto(
            caseVersion = timeline.currentVersion,
            complete = timeline.complete,
            entries =
                timeline.entries.map {
                    TimelineEntryDto(
                        it.seq,
                        it.kind.wire,
                        it.at,
                        it.caseVersion,
                        it.subject,
                        it.actorRole.wire,
                        it.statusFrom,
                        it.statusTo,
                    )
                },
        )

    fun toDto(comparison: VersionComparison) =
        VersionComparisonDto(
            from = comparison.from,
            to = comparison.to,
            complete = comparison.complete,
            answers = comparison.answers.map { AnswerDiffDto(it.key, it.change.wire, it.before, it.after) },
            formRows = comparison.formRows?.map { FormRowDiffDto(it.code, it.label, it.change.wire, it.before, it.after) },
            versionsWithoutComputation = comparison.versionsWithoutComputation,
        )

    fun toDto(outcome: RestoreOutcome) = RestoreResponseDto(CaseResponse.of(outcome.case), outcome.fromVersion, outcome.changed)
}
