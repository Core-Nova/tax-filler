package bg.taxfiller.filing.service

import bg.taxfiller.filing.event.CaseEventRecorder
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CorrectionBlock
import bg.taxfiller.filing.model.CorrectionPhase
import bg.taxfiller.filing.model.CorrectionState
import bg.taxfiller.filing.model.CorrectionWindowSource
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.CorrectionRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * Corrective returns (PV20). A filed return is frozen; a change to it is a new case of kind `corrective`, linked to the
 * filed case and its version, prefilled from it ([CorrectionPrefill]) and taken through the normal flow. One open
 * correction per filed case; only the latest return of the year is corrected. Who may start one: whoever may prepare
 * the return (`filing.prepare`: the owner, or a delegate with `filing:prepare` for that year), decided without the data
 * lock (the filed case itself is not written). Where today falls in the year's correction window comes from the rule
 * pack ([CorrectionWindowSource], `[verify deadline]`); it is shown, never used to refuse.
 */
@Service
class CorrectionService(
    private val access: CaseAccessService,
    private val cases: CaseRepository,
    private val corrections: CorrectionRepository,
    private val prefill: CorrectionPrefill,
    private val windows: CorrectionWindowSource,
    private val events: CaseEventRecorder,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(CorrectionService::class.java)

    /**
     * Starts the correction of the filed case [id] and returns it (version 1, `in_progress`). 409 `case_not_filed`,
     * `correction_already_open` or `not_latest_return` when [blockOf] says so.
     */
    @Transactional
    fun start(
        id: UUID,
        principal: Principal,
    ): TaxCase {
        access.authorizeStatusChange(id, principal, Permission.FILING_PREPARE)
        // the row lock makes two requests for the same return wait for each other: the second sees the open correction
        val original = cases.lockForUpdate(id) ?: throw NotFoundException("case_not_found")
        blockOf(original)?.let { throw blocked(it) }
        val correctionId = corrections.insert(original) ?: throw blocked(CorrectionBlock.OPEN)
        val actor = UUID.fromString(principal.auditActor)
        prefill.copy(original, correctionId, actor)
        val created = cases.find(correctionId)!!
        events.created(created)
        log.info("correction {} started for case {} version {}", created.id, original.id, original.version)
        return created
    }

    /** The correction side of a case for anyone who may read it: the link, the open correction, the window phase. */
    fun state(
        id: UUID,
        principal: Principal,
        bearerToken: String,
    ): CorrectionState {
        val case = access.authorize(id, principal, Permission.CASE_READ)
        val window = windows.windowOf(case.jurisdiction, bearerToken)
        return CorrectionState(
            case = case,
            openCorrectionId = corrections.openCorrectionOf(case.id),
            blockedBy = blockOf(case),
            phase = CorrectionPhase.on(window, today()),
            window = window,
        )
    }

    /** Why [case] cannot be corrected now, or null: it must be filed, have no open correction and be the year's latest. */
    private fun blockOf(case: TaxCase): CorrectionBlock? =
        when {
            CaseStatus.fromWire(case.status) != CaseStatus.FILED -> CorrectionBlock.NOT_FILED
            corrections.openCorrectionOf(case.id) != null -> CorrectionBlock.OPEN
            cases.currentOf(case.taxpayerId, case.country, case.taxYear)?.id != case.id -> CorrectionBlock.NOT_LATEST
            else -> null
        }

    private fun blocked(block: CorrectionBlock) = ConflictException(block.code, MESSAGES.getValue(block))

    /** The date in Bulgaria, where the deadlines are. */
    private fun today(): LocalDate = LocalDate.now(clock.withZone(SOFIA))

    private companion object {
        val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
        val MESSAGES =
            mapOf(
                CorrectionBlock.NOT_FILED to "Only a filed return can be corrected",
                CorrectionBlock.OPEN to "A correction of this return is already open",
                CorrectionBlock.NOT_LATEST to "Correct the latest return of this year",
            )
    }
}
