package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.CorrectionStateDto
import bg.taxfiller.filing.dto.CorrectionWindowDto
import bg.taxfiller.filing.model.CorrectionPhase
import bg.taxfiller.filing.model.CorrectionState

/** Correction state (PV20) to its response: ids, codes and the rule pack's dates, never a personal value. */
object CorrectionMapper {
    fun toDto(state: CorrectionState): CorrectionStateDto =
        CorrectionStateDto(
            caseId = state.case.id,
            kind = state.case.kind,
            originalCaseId = state.case.originalCaseId,
            originalVersion = state.case.originalVersion,
            openCorrectionId = state.openCorrectionId,
            canStart = state.blockedBy == null,
            blockedBy = state.blockedBy?.code,
            phase = state.phase.wire,
            noticeRequired = state.phase != CorrectionPhase.REPLACES_ORIGINAL,
            window = state.window?.let { CorrectionWindowDto(it.filingDeadline, it.correctionLimit, it.legalRef, it.verify) },
        )
}
