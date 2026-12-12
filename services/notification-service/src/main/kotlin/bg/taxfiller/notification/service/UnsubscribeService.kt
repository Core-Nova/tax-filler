package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.EmailCategory
import bg.taxfiller.notification.model.EmailCategoryState
import bg.taxfiller.notification.model.EmailFeatureOffException
import bg.taxfiller.notification.model.EmailPreferenceRejectedException
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.InvalidUnsubscribeTokenException
import bg.taxfiller.notification.model.UnsubscribeClaim
import bg.taxfiller.notification.model.UnsubscribeTokens
import bg.taxfiller.notification.repository.EmailPreferenceRepository
import bg.taxfiller.notification.repository.ErasureRepository
import java.time.Clock
import java.util.UUID

/** What a link names, for the confirmation: the category and whether the account still gets it. */
data class UnsubscribeView(
    val category: EmailCategory,
    val subscribed: Boolean,
)

/** One requested change of an e-mail category; [category] is the code as the client sent it. */
data class EmailCategoryChange(
    val category: String,
    val enabled: Boolean,
)

/**
 * One-click unsubscribe (U11, RFC 8058). The link carries a signed, expiring token of account and category, so the
 * call needs no sign-in. [view] changes nothing (a mail scanner may open the link); [unsubscribe] switches the category
 * off and gives the same answer every time. A token for a category that cannot be unsubscribed is invalid. An account
 * that was erased gets nothing written. Everything is 404 while `notifications.email_unsubscribe` is off.
 */
class UnsubscribeService(
    private val tokens: UnsubscribeTokens,
    private val preferences: EmailPreferenceRepository,
    private val erasures: ErasureRepository,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    fun view(token: String): UnsubscribeView {
        val claim = claimOf(token)
        val subscribed = !erasures.isErased(claim.accountId) && claim.category !in preferences.disabled(claim.accountId)
        return UnsubscribeView(claim.category, subscribed)
    }

    fun unsubscribe(token: String): UnsubscribeView {
        val claim = claimOf(token)
        if (!erasures.isErased(claim.accountId)) preferences.save(claim.accountId, claim.category, false, clock.instant())
        return UnsubscribeView(claim.category, false)
    }

    private fun claimOf(token: String): UnsubscribeClaim {
        if (!flags.enabled(FeatureFlags.EMAIL_UNSUBSCRIBE, null)) throw EmailFeatureOffException()
        val claim = tokens.verify(token) ?: throw InvalidUnsubscribeTokenException()
        if (!claim.category.optional) throw InvalidUnsubscribeTokenException()
        return claim
    }
}

/** The caller's e-mail preferences per category (U11). Categories that cannot be unsubscribed are listed as always on. */
class EmailPreferenceService(
    private val preferences: EmailPreferenceRepository,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    fun view(accountId: UUID): List<EmailCategoryState> {
        requireOn()
        val off = preferences.disabled(accountId)
        return EmailCategory.entries.map { EmailCategoryState(it, it !in off) }
    }

    fun update(
        accountId: UUID,
        changes: List<EmailCategoryChange>,
    ): List<EmailCategoryState> {
        requireOn()
        val checked = changes.mapIndexed { index, change -> check(index, change) }
        val now = clock.instant()
        checked.forEach { (category, enabled) -> preferences.save(accountId, category, enabled, now) }
        return view(accountId)
    }

    private fun check(
        index: Int,
        change: EmailCategoryChange,
    ): Pair<EmailCategory, Boolean> {
        val field = "settings[$index].category"
        val category = EmailCategory.fromCode(change.category) ?: throw EmailPreferenceRejectedException(field, "unknown_category")
        if (!category.optional) throw EmailPreferenceRejectedException(field, "setting_locked")
        return category to change.enabled
    }

    private fun requireOn() {
        if (!flags.enabled(FeatureFlags.EMAIL_UNSUBSCRIBE, null)) throw EmailFeatureOffException()
    }
}
