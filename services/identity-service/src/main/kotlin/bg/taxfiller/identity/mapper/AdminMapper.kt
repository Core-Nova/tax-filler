package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.AdminUserDto
import bg.taxfiller.identity.dto.MfaEnrolmentDto
import bg.taxfiller.identity.dto.MfaStatusDto
import bg.taxfiller.identity.dto.SessionDto
import bg.taxfiller.identity.model.AdminUser
import bg.taxfiller.identity.model.Caller
import bg.taxfiller.identity.model.MfaStatus
import bg.taxfiller.identity.model.SessionInfo
import bg.taxfiller.identity.model.TotpEnrolment
import bg.taxfiller.security.Role
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Component
import java.util.UUID

/** Pure conversions between the access token, domain models and the public DTOs. */
@Component
class AdminMapper {
    /** The caller recorded in the audit trail is the actor (`act`) when the token is delegated, else the subject. */
    fun caller(jwt: Jwt): Caller {
        val actor = (jwt.getClaim<Any?>("act") as? Map<*, *>)?.get("sub") as? String
        val id = parseId(actor ?: jwt.subject) ?: throw ProblemException(HttpStatus.FORBIDDEN, "forbidden", "Not allowed")
        val roles =
            (jwt.getClaim<Any?>("roles") as? List<*>)
                .orEmpty()
                .filterIsInstance<String>()
                .mapNotNull { name -> Role.entries.firstOrNull { it.name == name } }
                .toSet()
        val scopes =
            when (val raw = jwt.getClaim<Any?>("scope")) {
                is String -> raw.split(' ')
                is List<*> -> raw.filterIsInstance<String>()
                else -> emptyList()
            }.filter { it.isNotBlank() }.toSet()
        return Caller(id, roles, scopes)
    }

    /** The account itself, in person: a delegated token (an accountant acting for a client) never manages credentials. */
    fun self(jwt: Jwt): UUID {
        if (jwt.getClaim<Any?>("act") != null) throw ProblemException(HttpStatus.FORBIDDEN, "owner_in_person_required", "Not allowed")
        return parseId(jwt.subject) ?: throw ProblemException(HttpStatus.FORBIDDEN, "forbidden", "Not allowed")
    }

    /** An id in a path; one that is not a UUID names no account. */
    fun userId(raw: String): UUID = parseId(raw) ?: throw NotFoundException("user_not_found")

    fun parseRoles(names: List<String>): Set<Role> =
        names
            .map { name ->
                Role.entries.firstOrNull { it.name == name }
                    ?: throw ProblemException(HttpStatus.BAD_REQUEST, "unknown_role", "Unknown role")
            }.toSet()

    fun toDto(user: AdminUser) =
        AdminUserDto(
            id = user.id,
            email = user.email,
            status = user.status.wire,
            roles = user.roles.map { it.name }.sorted(),
            createdAt = user.createdAt,
            lastSignInAt = user.lastSignInAt,
            mfaEnabled = user.mfaEnabled,
        )

    fun toDto(session: SessionInfo) = SessionDto(session.id, session.createdAt, session.lastSeenAt, session.device)

    fun toDto(
        session: SessionInfo,
        currentId: String?,
    ) = SessionDto(session.id, session.createdAt, session.lastSeenAt, session.device, session.id == currentId)

    fun toDto(enrolment: TotpEnrolment) = MfaEnrolmentDto(enrolment.secret, enrolment.otpauthUri)

    fun toDto(status: MfaStatus) = MfaStatusDto(status.enabled, status.recoveryCodesLeft)

    private fun parseId(raw: String): UUID? = runCatching { UUID.fromString(raw) }.getOrNull()
}
