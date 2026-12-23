package bg.taxfiller.work.service

import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.FilerDirectory
import bg.taxfiller.work.model.TransitionContext
import bg.taxfiller.work.model.WorkDenyReasons

/**
 * Who may mark a job filed (AF33, flag `firm.filer_check`, per firm): besides `job.file`, a member must be listed by
 * practice-service's authorities register for the job's entity at the NRA today (a valid filing power of their own, or
 * the firm's power and an assignment to the client group), else 403 `filer_not_authorised`. The member is the token's
 * `sub` (a delegate acting for a member counts as that member; history still names `act`). A system move, a job with no
 * entity, or the flag off is not checked. An entity practice-service does not hold has no filer; an outage is 503
 * `filers_unavailable` and nothing changes, so the move can be repeated.
 */
class FilerCheck(
    private val flags: FeatureFlags,
    private val directory: FilerDirectory,
) {
    fun requireMayFile(context: TransitionContext) {
        val caller = context.caller
        if (caller.principal == null) return
        val entityId = uuidIn(context.record.data, ENTITY_ID) ?: return
        if (!flags.enabled(FeatureFlags.FILER_CHECK, caller.firmId.toString(), emptySet())) return
        if (caller.sub !in directory.filers(caller.firmId, entityId)) throw ForbiddenException(WorkDenyReasons.FILER_NOT_AUTHORISED)
    }

    companion object {
        private const val ENTITY_ID = "entityId"

        /** No check (tests and wiring without practice-service). */
        val NONE = FilerCheck({ _, _, _ -> false }, { _, _ -> emptySet() })
    }
}
