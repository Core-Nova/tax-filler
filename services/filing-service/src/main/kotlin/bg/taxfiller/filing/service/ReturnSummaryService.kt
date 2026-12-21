package bg.taxfiller.filing.service

import bg.taxfiller.filing.dto.SummaryResponse
import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.mapper.ReturnSummaryMapper
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.filing.repository.FirmCaseRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId

/**
 * The plain summary of a return and her paid note (AF60, flag `portal.return_summary`, 404 while off). The summary is
 * read from the latest stored computation ([ReturnSummaryMapper]); without one it is 404 `computation_not_found` (the
 * computation route makes one). The paid note is hers alone, in person: a day from the tax year's start up to today.
 */
@Service
class ReturnSummaryService(
    private val computations: ComputationRepository,
    private val firmCases: FirmCaseRepository,
    private val events: CaseEventRecorder,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    fun summary(
        case: TaxCase,
        principal: Principal,
    ): SummaryResponse {
        requireOn(case)
        val stored =
            computations.latest(case.id)
                ?: throw ProblemException(HttpStatus.NOT_FOUND, "computation_not_found", "The return has not been calculated yet")
        events.delegateRead(case, principal, DataCategory.COMPUTATION)
        return ReturnSummaryMapper.toResponse(case, stored)
    }

    fun paidNote(
        case: TaxCase,
        principal: Principal,
        paidOn: LocalDate?,
    ) {
        requireOn(case)
        if (principal.isDelegated) throw ProblemException(HttpStatus.FORBIDDEN, "owner_in_person_required", "Not allowed")
        val today = LocalDate.now(clock.withZone(ZONE))
        if (paidOn == null || paidOn.isAfter(today) || paidOn.year < case.taxYear) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "paid_on_invalid", "Give the day you paid")
        }
        firmCases.setPaidOn(case.id, paidOn)
    }

    private fun requireOn(case: TaxCase) {
        if (!flags.enabled(FeatureFlags.RETURN_SUMMARY, case.taxpayerId.toString())) {
            throw ProblemException(HttpStatus.NOT_FOUND, "not_found", "Not found")
        }
    }

    private companion object {
        /** Whose "today" a paid day is checked against: the NRA's. */
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
