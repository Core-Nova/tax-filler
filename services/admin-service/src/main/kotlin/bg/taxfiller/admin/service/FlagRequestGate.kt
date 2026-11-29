package bg.taxfiller.admin.service

import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/**
 * Decides who may read the snapshot and which environment a call means. The snapshot is for services holding
 * `flags:read` (a client scope, not yet a catalogue service set). Who may use the admin endpoints is declared on the
 * controller (`@Requires("admin.flags.write")`: a staff role holding it, second factor, never a delegate) and decided
 * by the shared decision function before the call reaches the service.
 */
class FlagRequestGate(
    private val environments: Set<String>,
    private val defaultEnvironment: String,
) {
    fun requireSnapshotReader(principal: Principal) {
        if (Scopes.FLAGS_READ !in principal.scopes) throw ForbiddenException("flags_read_scope_required")
    }

    /** The requested environment, or the configured default; an unknown name is a 400. */
    fun environment(requested: String?): String {
        val name = requested?.takeIf { it.isNotBlank() } ?: defaultEnvironment
        if (name !in environments) throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_environment", "Unknown environment")
        return name
    }
}
