package bg.taxfiller.identity.service

import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.PermissionGuard
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service

/**
 * D18: the shared decision function for callers that cannot embed it (the admin panel, scripts). It answers about the
 * caller's own token only: the subject comes from the token, the record from the request. identity-service knows the
 * grants, so a grant ended before its planned end is refused here at once (`grant_expired`), unlike in a service that
 * only reads the token. Each answer is a decision record like any other; when a staff member's or a delegate's record
 * cannot be written the call is 503 `audit_unavailable`.
 */
@Service
class AuthzCheckService(
    private val guard: PermissionGuard,
) {
    fun check(
        subject: Subject,
        permissionKey: String,
        resource: Resource,
    ): Decision {
        val permission =
            Permission.fromKey(permissionKey)
                ?: throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_permission", "No such permission in the catalogue")
        return guard.decide(subject, listOf(permission), resource)
    }
}
