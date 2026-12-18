package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.BreakGlassSession
import bg.taxfiller.identity.model.BreakGlassStatus
import bg.taxfiller.identity.model.BreakGlassToken
import bg.taxfiller.identity.model.Caller
import bg.taxfiller.identity.model.NewBreakGlassRequest
import bg.taxfiller.identity.repository.BreakGlassRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.security.Roles
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Signs the read-only break-glass token for [lifetime]; implemented in config with the service's signing key. Token
 * times come from the wall clock, as every token's do (decoders check them against it).
 */
fun interface BreakGlassTokenIssuer {
    fun issue(
        session: BreakGlassSession,
        amr: Set<String>,
        lifetime: Duration,
    ): BreakGlassToken
}

/** Tells the user that support opened their data (template `break_glass_opened`), after the commit. */
fun interface BreakGlassNotifier {
    fun opened(
        userId: UUID,
        email: String,
        at: Instant,
    )
}

/**
 * Break-glass (PV13): a support member asks to read one user's data for a support ticket; another staff member with
 * `breakglass.approve` (ADMIN) approves or rejects; the requester then takes one read-only token that lives
 * [IdentityProperties.BreakGlass.tokenMinutes] and carries the claim `bg` (`id`, `ticket`, `sub` = the user). The
 * decision function lets that token read only that user's records (`breakGlass` condition) and nothing else.
 * Permissions are checked before this service by `@Requires`; every call is a decision record. Rules here: never on
 * oneself or on a staff account, the approver is not the requester, a request lapses after `approvalHours`, an approval
 * after `openHours`, and the token is issued once. The user is notified when it is opened.
 */
@Service
class BreakGlassService(
    private val sessions: BreakGlassRepository,
    private val users: UserRepository,
    private val issuer: BreakGlassTokenIssuer,
    private val notifier: BreakGlassNotifier,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(BreakGlassService::class.java)

    @Transactional
    fun request(
        caller: Caller,
        request: NewBreakGlassRequest,
    ): BreakGlassSession {
        if (request.targetUser == caller.id) throw ProblemException(HttpStatus.BAD_REQUEST, SELF_TARGET, "Not on your own account")
        users.findById(request.targetUser) ?: throw NotFoundException(USER_NOT_FOUND)
        if (Roles.hasStaffRole(users.roles(request.targetUser))) throw ForbiddenException(STAFF_TARGET)
        val session =
            BreakGlassSession(
                id = UUID.randomUUID(),
                ticket = request.ticket,
                reason = request.reason,
                requestedBy = caller.id,
                targetUser = request.targetUser,
                status = BreakGlassStatus.PENDING,
                decidedBy = null,
                createdAt = clock.instant(),
                decidedAt = null,
                openedAt = null,
                expiresAt = null,
            )
        sessions.insert(session)
        log.info("break-glass requested session={} reason={} by={}", session.id, session.reason.code, caller.id)
        return session
    }

    /** The approval queue: pending requests still inside the approval window. */
    fun pending(): List<BreakGlassSession> = sessions.listPending(clock.instant().minus(approvalWindow()))

    @Transactional
    fun decide(
        caller: Caller,
        id: UUID,
        approve: Boolean,
    ): BreakGlassSession {
        val session = load(id)
        if (session.requestedBy == caller.id) throw ForbiddenException(SECOND_ADMIN_REQUIRED)
        if (session.status != BreakGlassStatus.PENDING) throw ConflictException(NOT_PENDING, "The request was already decided")
        val now = clock.instant()
        if (session.createdAt.plus(approvalWindow()) <= now) throw ConflictException(LAPSED, "The request lapsed")
        val to = if (approve) BreakGlassStatus.APPROVED else BreakGlassStatus.REJECTED
        if (!sessions.decide(id, to, caller.id, now)) throw ConflictException(NOT_PENDING, "The request was already decided")
        log.info("break-glass {} session={} by={}", to.code, id, caller.id)
        return load(id)
    }

    /** Opens the approved session once and returns its token; only the requester may, in the same signed-in session. */
    @Transactional
    fun open(
        caller: Caller,
        id: UUID,
        amr: Set<String>,
    ): BreakGlassToken {
        val session = load(id)
        if (session.requestedBy != caller.id) throw NotFoundException(NOT_FOUND)
        val now = clock.instant()
        val decidedAt = session.decidedAt
        if (session.status != BreakGlassStatus.APPROVED || decidedAt == null) {
            throw ConflictException(NOT_APPROVED, "The request is not approved or was already opened")
        }
        if (decidedAt.plus(Duration.ofHours(props.breakGlass.openHours)) <= now) throw ConflictException(LAPSED, "The approval lapsed")
        val token = issuer.issue(session, amr, Duration.ofMinutes(props.breakGlass.tokenMinutes))
        // the token is handed out only if this call is the one that opened the session
        if (!sessions.markOpened(id, now, token.expiresAt)) throw ConflictException(NOT_APPROVED, "The request was already opened")
        users.findById(session.targetUser)?.let { notifier.opened(it.id, it.email, now) }
        log.info("break-glass opened session={} by={} until={}", id, caller.id, token.expiresAt)
        return token
    }

    /** The caller's own requests, newest first (the support member's "my requests"). */
    fun mine(caller: Caller): List<BreakGlassSession> = sessions.listByRequester(caller.id, MINE_LIMIT)

    /**
     * Ends the caller's opened session before its token runs out. The token is held by the BFF, which drops it; this
     * records when access ended. Only the requester (another caller gets 404), only while open and unexpired.
     */
    @Transactional
    fun end(
        caller: Caller,
        id: UUID,
    ): BreakGlassSession {
        val session = load(id)
        if (session.requestedBy != caller.id) throw NotFoundException(NOT_FOUND)
        if (!sessions.markEnded(id, clock.instant())) throw ConflictException(NOT_OPEN, "The session is not open")
        log.info("break-glass ended session={} by={}", id, caller.id)
        return load(id)
    }

    private fun load(id: UUID): BreakGlassSession = sessions.findById(id) ?: throw NotFoundException(NOT_FOUND)

    private fun approvalWindow(): Duration = Duration.ofHours(props.breakGlass.approvalHours)

    companion object {
        const val NOT_FOUND = "break_glass_not_found"
        const val USER_NOT_FOUND = "user_not_found"
        const val SELF_TARGET = "self_target_not_allowed"
        const val STAFF_TARGET = "staff_target_not_allowed"
        const val SECOND_ADMIN_REQUIRED = "second_admin_required"
        const val NOT_PENDING = "break_glass_not_pending"
        const val NOT_APPROVED = "break_glass_not_approved"
        const val LAPSED = "break_glass_lapsed"
        const val NOT_OPEN = "break_glass_not_open"
        const val MINE_LIMIT = 50
    }
}
