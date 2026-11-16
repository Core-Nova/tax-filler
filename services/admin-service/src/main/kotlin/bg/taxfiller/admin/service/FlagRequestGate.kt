package bg.taxfiller.admin.service

import bg.taxfiller.security.Principal
import bg.taxfiller.security.Role
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/**
 * Decides who may call and which environment a call means. Every endpoint passes through it, so the
 * rules live in one place: the snapshot is for services holding `flags:read`, the admin endpoints are for
 * a signed-in ADMIN in person (never a delegate).
 */
class FlagRequestGate(
    private val environments: Set<String>,
    private val defaultEnvironment: String,
) {
    fun requireSnapshotReader(principal: Principal) {
        if (Scopes.FLAGS_READ !in principal.scopes) throw ForbiddenException("flags_read_scope_required")
    }

    fun requireAdmin(principal: Principal) {
        if (!principal.hasRole(Role.ADMIN) || principal.isDelegated) throw ForbiddenException("admin_role_required")
    }

    /** The requested environment, or the configured default; an unknown name is a 400. */
    fun environment(requested: String?): String {
        val name = requested?.takeIf { it.isNotBlank() } ?: defaultEnvironment
        if (name !in environments) throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_environment", "Unknown environment")
        return name
    }
}
