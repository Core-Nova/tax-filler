package bg.taxfiller.filing.dto

import java.time.LocalDate
import java.util.UUID

/** The rule pack's correction window of the case's tax year (PV20, `[verify deadline]`). */
data class CorrectionWindowDto(
    val filingDeadline: LocalDate,
    val correctionLimit: LocalDate,
    val legalRef: String,
    val verify: Boolean,
)

/**
 * `GET /v1/cases/{id}/correction` (PV20): what the case corrects, its open correction, whether a correction can be started
 * now (`blockedBy` says why not) and where today falls in the year's correction window (`phase`; `window` is null when
 * the rule pack could not be read, and then `phase` is `unknown`). `noticeRequired`: the client shows "check the deadline
 * with the NRA" (every phase but `replaces_original`).
 */
data class CorrectionStateDto(
    val caseId: UUID,
    val kind: String,
    val originalCaseId: UUID?,
    val originalVersion: Int?,
    val openCorrectionId: UUID?,
    val canStart: Boolean,
    val blockedBy: String?,
    val phase: String,
    val noticeRequired: Boolean,
    val window: CorrectionWindowDto?,
)
