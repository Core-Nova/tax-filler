package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.PublicPage
import bg.taxfiller.practice.model.SelfSignupDetails
import bg.taxfiller.practice.model.SelfSignups
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.PublicPageStore
import bg.taxfiller.practice.repository.SelfSignupRow
import bg.taxfiller.practice.repository.SelfSignupStore
import org.slf4j.LoggerFactory
import java.time.Clock
import java.util.UUID

/** What the consumer reads besides the records: its idempotency table, the firm's page, identity and the flags. */
data class SelfSignupSources(
    val signups: SelfSignupStore,
    val pages: PublicPageStore,
    val identity: SelfSignups,
    val flags: FeatureFlags,
    val readiness: PageReadiness,
)

/**
 * `identity.firm.self_signup_verified.v1` (AF56, flag `portal.self_signup`; off for the firm: the event is passed over
 * and nothing is recorded). A sign-up already handled changes nothing (`self_signup`). A firm whose page is closed (or
 * has `portal.public_page` off) records it `refused` and makes nothing. Otherwise identity is asked for the person
 * (outside any transaction; when it cannot answer, the event comes again) and [SelfSignupRecords] makes the prospect,
 * lead, contact and portal access in one transaction. A sign-up identity no longer has (404, 410), of another firm or
 * with an address the contact record refuses is `refused`. Logs name ids only, never the name or the address.
 */
class SelfSignupService(
    private val sources: SelfSignupSources,
    private val records: SelfSignupRecords,
    private val transactions: FirmTransactions,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(SelfSignupService::class.java)

    fun verified(
        firmId: UUID,
        signupId: UUID,
    ) {
        val firm = firmId.toString()
        if (!sources.flags.enabled(FeatureFlags.PRACTICE, firm, emptySet()) ||
            !sources.flags.enabled(FeatureFlags.SELF_SIGNUP, firm, emptySet())
        ) {
            log.info("self sign-up passed over (flag off) firm={} signup={}", firmId, signupId)
            return
        }
        val page = openPage(firmId, signupId) ?: return
        val details = sources.identity.read(signupId)
        val outcome =
            try {
                transactions.inFirm(firmId) { make(firmId, signupId, page, details) }
            } catch (_: ValidationFailedException) {
                transactions.inFirm(firmId) { refuse(firmId, signupId) }
                REFUSED_INVALID
            }
        log.info("self sign-up {} firm={} signup={}", outcome, firmId, signupId)
    }

    /** The firm's open page, or null when the sign-up was handled already or is refused here (page closed or flag off). */
    private fun openPage(
        firmId: UUID,
        signupId: UUID,
    ): PublicPage? =
        transactions.inFirm(firmId) {
            if (sources.signups.find(signupId) != null) {
                log.info("self sign-up already handled firm={} signup={}", firmId, signupId)
                return@inFirm null
            }
            val page = sources.pages.find(firmId)
            if (sources.readiness.serves(firmId, page) &&
                sources.flags.enabled(FeatureFlags.PUBLIC_PAGE, firmId.toString(), emptySet())
            ) {
                return@inFirm page
            }
            refuse(firmId, signupId)
            log.info("self sign-up refused (page closed) firm={} signup={}", firmId, signupId)
            null
        }

    private fun make(
        firmId: UUID,
        signupId: UUID,
        page: PublicPage,
        details: SelfSignupDetails?,
    ): String {
        if (sources.signups.find(signupId) != null) return HANDLED
        if (details == null || details.firmId != firmId || details.signupId != signupId) {
            refuse(firmId, signupId)
            return REFUSED_GONE
        }
        val row = records.create(page, details)
        // a delivery running at the same time recorded it first: roll this one back; the redelivery finds it handled
        check(sources.signups.add(row)) { "self sign-up handled concurrently" }
        return JOINED
    }

    private fun refuse(
        firmId: UUID,
        signupId: UUID,
    ) {
        sources.signups.add(
            SelfSignupRow(UUID.randomUUID(), firmId, signupId, null, null, null, null, null, SelfSignupRow.REFUSED, clock.instant()),
        )
    }

    private companion object {
        const val JOINED = "joined"
        const val HANDLED = "already handled"
        const val REFUSED_GONE = "refused (gone or another firm)"
        const val REFUSED_INVALID = "refused (invalid details)"
    }
}
