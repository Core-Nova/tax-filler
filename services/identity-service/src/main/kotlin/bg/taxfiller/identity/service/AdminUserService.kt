package bg.taxfiller.identity.service

import bg.taxfiller.identity.UserService
import bg.taxfiller.identity.entity.AdminUserEntity
import bg.taxfiller.identity.model.AdminUser
import bg.taxfiller.identity.model.Caller
import bg.taxfiller.identity.model.SessionInfo
import bg.taxfiller.identity.model.UserStatus
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.security.Role
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/** Refresh-token side of "sessions": what identity-service knows about a user's signed-in clients. */
interface UserSessions {
    fun list(userId: UUID): List<SessionInfo>

    /** Ends one session of the user; false when the user has no such session. */
    fun revoke(
        userId: UUID,
        sessionId: String,
    ): Boolean

    /** Revokes every refresh token of the user; returns how many sessions ended. */
    fun revokeAll(userId: UUID): Int

    /** Ends every session of the user except [keep] (which must be theirs); returns the ids that ended. */
    fun revokeOthers(
        userId: UUID,
        keep: String,
    ): List<String>
}

/** One log line per admin call: who (token `act`, else `sub`), what, on which account, and whether it was allowed. No email. */
@Service
class AdminAudit {
    private val log = LoggerFactory.getLogger("audit.admin")

    fun record(
        actor: UUID,
        action: String,
        target: UUID?,
        outcome: String,
    ) {
        log.info("admin_action actor={} action={} target={} outcome={}", actor, action, target ?: "-", outcome)
    }

    /** A call the decision function refused before the service ran (`@Requires`); the actor may not be an account id. */
    fun refused(
        actor: String,
        action: String,
        target: UUID?,
        reason: String,
    ) {
        log.info("admin_action actor={} action={} target={} outcome=refused:{}", actor, action, target ?: "-", reason)
    }
}

/**
 * The admin rule the permission catalogue cannot express, because it depends on the target account. Who may call an
 * admin operation at all is declared on the controllers (`@Requires("admin.users.read")`, `admin.users.roles`) and
 * decided by the shared decision function: a staff role holding it, a second factor, and never a token with `act`.
 */
@Service
class AdminAccessPolicy {
    /** Support staff must not be able to lock out or sign out administrators. */
    fun requireMayActOn(
        caller: Caller,
        targetRoles: Set<Role>,
    ) {
        if (Role.ADMIN in targetRoles && !caller.has(Role.ADMIN)) throw ForbiddenException("admin_account_protected")
    }
}

/** The X10 operations on accounts. Every public method audits itself, allowed or not. */
@Service
class AdminUserService(
    private val users: AdminUserRepository,
    private val access: AdminAccessPolicy,
    private val audit: AdminAudit,
    private val sessions: UserSessions,
    private val verification: UserService,
    private val accountants: AccountantVerificationService,
    private val clock: Clock,
) {
    fun find(
        caller: Caller,
        email: String,
    ): List<AdminUser> =
        audited(caller, "user.search", null) {
            listOfNotNull(users.findByEmail(email)).map(::toModel)
        }

    @Transactional
    fun lock(
        caller: Caller,
        id: UUID,
    ) = audited(caller, "user.lock", id) {
        val target = actionable(caller, id)
        if (target.id == caller.id) throw ConflictException("cannot_lock_self")
        users.lock(id)
        sessions.revokeAll(id)
    }

    @Transactional
    fun unlock(
        caller: Caller,
        id: UUID,
    ) = audited(caller, "user.unlock", id) {
        actionable(caller, id)
        users.unlock(id)
    }

    @Transactional
    fun resendVerification(
        caller: Caller,
        id: UUID,
    ) = audited(caller, "user.resend_verification", id) {
        val target = actionable(caller, id)
        if (target.emailVerified) throw ConflictException("already_verified")
        verification.resendVerification(target.id, target.email)
    }

    fun signOutEverywhere(
        caller: Caller,
        id: UUID,
    ) = audited(caller, "user.sign_out_everywhere", id) {
        actionable(caller, id)
        sessions.revokeAll(id)
    }

    @Transactional
    fun setRoles(
        caller: Caller,
        id: UUID,
        requested: Set<Role>,
    ): AdminUser =
        audited(caller, "user.set_roles", id) {
            val target = users.findById(id) ?: throw NotFoundException("user_not_found")
            val roles = requested + Role.TAX_USER
            if (target.id == caller.id && Role.ADMIN !in roles) throw ConflictException("cannot_remove_own_admin")
            val before = users.roles(id)
            accountants.alignWithRoles(caller, id, before, roles)
            users.replaceRoles(id, roles)
            // a removed role must not live on in refresh tokens
            if (!roles.containsAll(before)) sessions.revokeAll(id)
            toModel(target)
        }

    fun sessionsOf(
        caller: Caller,
        id: UUID,
    ): List<SessionInfo> =
        audited(caller, "user.sessions", id) {
            actionable(caller, id)
            sessions.list(id)
        }

    private fun actionable(
        caller: Caller,
        id: UUID,
    ): AdminUserEntity {
        val target = users.findById(id) ?: throw NotFoundException("user_not_found")
        access.requireMayActOn(caller, users.roles(id))
        return target
    }

    private fun toModel(entity: AdminUserEntity) =
        AdminUser(
            id = entity.id,
            email = entity.email,
            status = statusOf(entity),
            roles = users.roles(entity.id),
            createdAt = entity.createdAt,
            lastSignInAt = entity.lastSignInAt,
            mfaEnabled = entity.mfaEnabled,
            signInMethods = listOfNotNull("password".takeIf { entity.passwordSet }, "google".takeIf { entity.googleLinked }),
        )

    private fun statusOf(entity: AdminUserEntity): UserStatus =
        when {
            entity.status == "deletion_requested" -> UserStatus.DELETION_REQUESTED
            entity.status == "locked" || entity.lockedUntil?.isAfter(clock.instant()) == true -> UserStatus.LOCKED
            !entity.emailVerified -> UserStatus.UNVERIFIED
            else -> UserStatus.ACTIVE
        }

    private fun <T> audited(
        caller: Caller,
        action: String,
        target: UUID?,
        block: () -> T,
    ): T {
        try {
            return block().also { audit.record(caller.id, action, target, "ok") }
        } catch (e: ProblemException) {
            audit.record(caller.id, action, target, "refused:${e.code}")
            throw e
        }
    }
}
