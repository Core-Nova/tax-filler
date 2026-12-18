package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.entity.ApprovalLinkEntity
import bg.taxfiller.identity.model.ApprovalCodeOutcome
import bg.taxfiller.identity.model.ApprovalCodes
import bg.taxfiller.identity.model.ApprovalLinkState
import bg.taxfiller.identity.model.ApprovalLinkStatus
import bg.taxfiller.identity.model.ApprovalLinkTokens
import bg.taxfiller.identity.model.ApprovalToken
import bg.taxfiller.identity.model.ApprovalVerifyOutcome
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant

/** Signs the approval token of a used link (AC07): for filing-service's audience only, see `JwtApprovalTokenIssuer`. */
fun interface ApprovalTokenIssuer {
    fun issue(
        link: ApprovalLinkEntity,
        now: Instant,
    ): ApprovalToken
}

/**
 * The client's side of an approval link (AC07), anonymous: the link token is the first proof (it reached the mailbox),
 * a 6-digit code mailed to the same address when the page asks is the second. Rules: unknown or malformed token 404
 * `approval_link_not_found`; used, revoked, locked or expired 410 `approval_link_gone` (a replay included). Codes: 10
 * minutes, one a minute, five per link; five wrong codes lock the link. The right code turns the link `used` in one
 * statement (`open` only), so of two racing requests exactly one gets the approval token; the other is 410. The token is
 * found by id and its hash compared in constant time. Logged: link ids only, never a token, code or address.
 */
@Service
class ApprovalLinkVerificationService(
    private val stores: ApprovalLinkStores,
    private val tokens: ApprovalTokenIssuer,
    private val flags: FeatureFlags,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ApprovalLinkVerificationService::class.java)

    /** What the page shows first; reading changes nothing, so a mail scanner opening the link spends nothing. */
    @Transactional
    fun open(token: String): ApprovalLinkState {
        val link = usable(token)
        val codeSent = link.codeHash != null && link.codeExpiresAt?.isAfter(clock.instant()) == true
        return ApprovalLinkState(link.expiresAt, codeSent)
    }

    @Transactional
    fun sendCode(token: String): ApprovalCodeOutcome {
        val link = usable(token)
        val now = clock.instant()
        val settings = props.approvalLinks
        val nextAllowed = link.codeSentAt?.plus(settings.codeInterval)
        if (nextAllowed != null && now.isBefore(nextAllowed)) {
            return ApprovalCodeOutcome.TooSoon(Duration.between(now, nextAllowed).toSeconds().coerceAtLeast(1))
        }
        if (link.codesSent >= settings.maxCodes) return ApprovalCodeOutcome.LimitReached
        val client = stores.clients.find(link.workspaceId, link.taxpayerId)
        val address = client?.takeIf { it.claimedAt == null }?.emailCipher?.let { stores.cipher.decrypt(it) } ?: throw gone()
        val code = ApprovalCodes.generate()
        val expiresAt = now.plus(Duration.ofMinutes(settings.codeMinutes))
        stores.links.storeCode(link.id, ApprovalCodes.hash(code), expiresAt, now)
        stores.notifier.requestCode(link.taxpayerId, address, code)
        log.info("approval link code sent link={}", link.id)
        return ApprovalCodeOutcome.Sent(expiresAt)
    }

    @Transactional
    fun verify(
        token: String,
        code: String,
    ): ApprovalVerifyOutcome {
        val link = usable(token)
        val now = clock.instant()
        val stored = link.codeHash
        if (stored == null || link.codeExpiresAt?.isAfter(now) != true) return ApprovalVerifyOutcome.CodeExpired
        if (!ApprovalCodes.matches(code.trim(), stored)) {
            val failures = stores.links.countFailure(link.id, props.approvalLinks.maxFailures)
            log.info("approval link wrong code link={} failures={}", link.id, failures)
            val left = props.approvalLinks.maxFailures - failures
            return if (left <= 0) ApprovalVerifyOutcome.Locked else ApprovalVerifyOutcome.WrongCode(left)
        }
        if (!stores.links.markUsed(link.id, now)) throw gone()
        log.info("approval link used link={} case={}", link.id, link.caseId)
        return ApprovalVerifyOutcome.Verified(tokens.issue(link, now))
    }

    /** The open, unexpired link of [token], locked for this request; else 404 or 410 (and nothing is written). */
    private fun usable(token: String): ApprovalLinkEntity {
        if (!flags.enabled(FeatureFlags.MANAGED_CLIENTS) || !flags.enabled(FeatureFlags.CLIENT_APPROVAL_LINK)) throw NotFoundException()
        val (id, hash) = ApprovalLinkTokens.parse(token) ?: throw notFound()
        val link = stores.links.lock(id) ?: throw notFound()
        if (!ApprovalLinkTokens.sameHash(link.tokenHash, hash)) throw notFound()
        if (ApprovalLinkStatus.of(link.status) != ApprovalLinkStatus.OPEN || !clock.instant().isBefore(link.expiresAt)) throw gone()
        return link
    }

    private fun notFound() = NotFoundException(LINK_NOT_FOUND)

    private fun gone() = ProblemException(HttpStatus.GONE, LINK_GONE, "This link was used, replaced or has expired")

    companion object {
        const val LINK_NOT_FOUND = "approval_link_not_found"
        const val LINK_GONE = "approval_link_gone"
    }
}
