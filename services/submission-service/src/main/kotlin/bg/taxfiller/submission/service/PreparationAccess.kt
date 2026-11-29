package bg.taxfiller.submission.service

import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.web.UnauthorizedException
import bg.taxfiller.web.authz.PermissionGuard
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Who may touch a preparation, decided by the shared decision function: `filing.prepare` on a record owned by the
 * taxpayer, so the taxpayer in person or a delegate whose grant holds `filing:prepare` for the tax year. Anyone with no
 * relationship is told it does not exist (404 [code]); a delegate outside the grant gets 403 with the reason. A
 * preparation is an immutable snapshot, so it is never locked. Checked on every request.
 */
@Component
class PreparationAccess(
    private val guard: PermissionGuard,
) {
    fun check(
        principal: Principal,
        preparation: Preparation,
        code: String,
    ): Preparation {
        val resource = Resource(PREPARATION, preparation.id.toString(), preparation.taxpayerSub.toString(), preparation.taxYear)
        guard.require(principal, Permission.FILING_PREPARE, resource, code)
        return preparation
    }

    /** A preparation that does not exist: the attempt is recorded as a refusal (PV08), then answered 404 [code]. */
    fun missing(
        principal: Principal,
        id: UUID,
        code: String,
    ): Nothing = guard.requireFound(principal, listOf(Permission.FILING_PREPARE), PREPARATION, id.toString(), code)

    /** The token subject (the taxpayer) as an id; a subject that is not one is not a token of ours. */
    fun subject(principal: Principal): UUID = id(principal.subject)

    /** The audit actor: `act.sub`, else `sub`. */
    fun actor(principal: Principal): UUID = id(principal.auditActor)

    private fun id(value: String): UUID = runCatching { UUID.fromString(value) }.getOrElse { throw UnauthorizedException("invalid_token") }

    private companion object {
        const val PREPARATION = "preparation"
    }
}
