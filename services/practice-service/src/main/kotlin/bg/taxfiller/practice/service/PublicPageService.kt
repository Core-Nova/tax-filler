package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ConsumerMath
import bg.taxfiller.practice.model.ConsumerTerms
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.model.PublicFirmPage
import bg.taxfiller.practice.model.PublicPage
import bg.taxfiller.practice.model.PublicPageView
import bg.taxfiller.practice.model.PublicService
import bg.taxfiller.practice.model.SlugTakenException
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.BrandingStore
import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.practice.repository.PublicPageStore
import bg.taxfiller.records.IfMatch
import bg.taxfiller.web.NotFoundException
import org.springframework.dao.DuplicateKeyException
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate
import java.util.UUID

/** What the public page reads besides its own table: the firm's branding, the members seen active, the flags, what an open page needs and the VAT rates. */
data class PublicPageParts(
    val store: PublicPageStore,
    val branding: BrandingStore,
    val members: MemberDirectory,
    val flags: FeatureFlags,
    val readiness: PageReadiness,
    val terms: ConsumerTerms,
)

/**
 * A firm's public page (AF56, flag `portal.public_page`; off: 404): members read it with `firm.read`, set it with
 * `firm.manage` and `If-Match` once it exists. An open page needs an address (`slug`, unique across firms: 409
 * `slug_taken`); its services must be live catalogue services (400 `service_not_live`), its lead owner and the members to
 * tell members seen active, by identity's member events or by their own token (400 `not_member`). The tokenless read finds the firm by the address and shows only an open page
 * of a firm with the flag on that says who the firm is in law and how it handles the data of who signs up (V47, [PageReadiness]:
 * one opened before that is not served until it does, and members see what is missing), with its live services and, when the firm has portal branding on, its name, colour and logo.
 */
class PublicPageService(
    private val parts: PublicPageParts,
    private val transactions: FirmTransactions,
    private val clock: Clock,
) {
    private val store = parts.store

    fun read(caller: Caller): PublicPageView {
        requireOn(caller.firmId)
        return transactions.inFirm(caller.firmId) { viewOf(caller.firmId, store.find(caller.firmId)) }
    }

    fun update(
        caller: Caller,
        change: PublicPage,
        ifMatch: String?,
    ): PublicPageView {
        requireOn(caller.firmId)
        return try {
            transactions.inFirm(caller.firmId) {
                val current = store.find(caller.firmId)
                if (current.version > 0) IfMatch.require(ifMatch, current.version)
                val page = checked(caller.firmId, current, change)
                if (page.enabled) parts.readiness.requireDetails(caller.firmId)
                viewOf(caller.firmId, store.save(caller.firmId, page, clock.instant(), caller.actorId))
            }
        } catch (_: DuplicateKeyException) {
            throw SlugTakenException()
        }
    }

    /** The open page at [slug] for anyone; 404 alike for an unknown address, a closed page and a firm with a flag off. */
    fun publicView(slug: String): PublicFirmPage {
        if (!SLUG.matches(slug)) throw NotFoundException()
        val firmId = transactions.withoutFirm { store.firmOfSlug(slug) } ?: throw NotFoundException()
        val firm = firmId.toString()
        if (!parts.flags.enabled(FeatureFlags.PRACTICE, firm, emptySet())) throw NotFoundException()
        requireOn(firmId)
        val withBranding = parts.flags.enabled(FeatureFlags.PORTAL_BRANDING, firm, emptySet())
        return transactions.inFirm(firmId) {
            val page = store.find(firmId).takeIf { parts.readiness.serves(firmId, it) } ?: throw NotFoundException()
            val branding = if (withBranding) parts.branding.find(firmId).takeIf { it.version > 0 } else null
            val trader = parts.readiness.trader(firmId)
            val services = store.liveServices(firmId, page.serviceIds).map { withVat(it, trader) }
            PublicFirmPage(firmId, page, branding, services, parts.flags.enabled(FeatureFlags.SELF_SIGNUP, firm, emptySet()), trader)
        }
    }

    /**
     * The address of [firmId]'s open page, for a link that names the firm (identity's "sign in and join" mail); 404 alike
     * for an id that is none, an unknown firm, a closed page and a firm with a flag off, as [publicView].
     */
    fun slugOf(firm: String): String {
        val firmId = runCatching { UUID.fromString(firm) }.getOrNull() ?: throw NotFoundException()
        if (!parts.flags.enabled(FeatureFlags.PRACTICE, firmId.toString(), emptySet())) throw NotFoundException()
        requireOn(firmId)
        return transactions.inFirm(firmId) {
            store
                .find(firmId)
                .takeIf { parts.readiness.serves(firmId, it) }
                ?.slug ?: throw NotFoundException()
        }
    }

    private fun checked(
        firmId: UUID,
        current: PublicPage,
        change: PublicPage,
    ): PublicPage {
        val problems = mutableListOf<FieldProblem>()
        val slug =
            change.slug
                ?.trim()
                ?.lowercase()
                ?.ifEmpty { null }
        if (slug != null && !SLUG.matches(slug)) problems += FieldProblem(SLUG_FIELD, "invalid")
        if (change.enabled && slug == null) problems += FieldProblem(SLUG_FIELD, "required")
        problems += textProblems(INTRO, change.intro) + textProblems(HOW_IT_WORKS, change.howItWorks)
        problems += privacyProblems(change)
        val serviceIds = change.serviceIds.distinct()
        val live = store.liveServices(firmId, serviceIds).map { it.id }.toSet()
        serviceIds.forEachIndexed { i, id -> if (id !in live) problems += FieldProblem("$SERVICE_IDS[$i]", "service_not_live") }
        val owner = change.leadOwnerId
        if (owner != null && owner != current.leadOwnerId && !active(firmId, owner)) problems += FieldProblem(LEAD_OWNER, "not_member")
        val notify = change.notifyMemberIds.distinct()
        notify.forEachIndexed { i, id ->
            if (id !in current.notifyMemberIds && !active(firmId, id)) problems += FieldProblem("$NOTIFY[$i]", "not_member")
        }
        if (problems.isNotEmpty()) throw ValidationFailedException(problems)
        return change.copy(slug = slug, serviceIds = serviceIds, notifyMemberIds = notify)
    }

    private fun viewOf(
        firmId: UUID,
        page: PublicPage,
    ): PublicPageView = PublicPageView(page, parts.readiness.missing(firmId, page))

    /** The fee a person would pay (V47): the firm's fee is net, so a firm registered for VAT has this year's rate added. */
    private fun withVat(
        service: PublicService,
        trader: FirmLegalDetails,
    ): PublicService {
        if (service.feeAmount == null || trader.vatRegistered != true) return service
        val rate = parts.terms.vatRateOf(LocalDate.ofInstant(clock.instant(), parts.terms.zone).year)
        val gross = ConsumerMath.gross(BigDecimal(service.feeAmount), rate).toPlainString()
        return service.copy(feeAmount = gross, vatRate = rate.stripTrailingZeros().toPlainString())
    }

    /** V47: a link is https; an open page has the link or the Bulgarian text. */
    private fun privacyProblems(change: PublicPage): List<FieldProblem> {
        val problems = textProblems(PRIVACY_TEXT, change.privacyText, MAX_PRIVACY).toMutableList()
        if (change.privacyUrl != null && !PageReadiness.isHttps(change.privacyUrl)) problems += FieldProblem(PRIVACY_URL, "invalid")
        if (change.enabled && !change.hasPrivacy) problems += FieldProblem(PRIVACY_URL, "required")
        return problems
    }

    private fun textProblems(
        field: String,
        texts: Map<String, String>,
        max: Int = MAX_TEXT,
    ): List<FieldProblem> =
        texts.mapNotNull { (language, text) ->
            when {
                language !in LANGUAGES -> FieldProblem("$field.$language", "invalid")
                text.length > max -> FieldProblem("$field.$language", "too_long")
                else -> null
            }
        }

    private fun active(
        firmId: UUID,
        member: UUID,
    ): Boolean = parts.members.isSeenActive(firmId, member.toString())

    private fun requireOn(firmId: UUID) {
        if (!parts.flags.enabled(FeatureFlags.PUBLIC_PAGE, firmId.toString(), emptySet())) throw NotFoundException()
    }

    companion object {
        /** A page address: lower-case letters, digits and inner hyphens, 3 to 48 characters. */
        val SLUG = Regex("^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$")
        val LANGUAGES = setOf("bg", "en")
        const val MAX_TEXT = 2000

        /** A privacy text is longer than an introduction; still short enough to read on the page. */
        const val MAX_PRIVACY = 8000
        private const val PRIVACY_TEXT = "privacyText"
        private const val PRIVACY_URL = "privacyUrl"
        private const val SLUG_FIELD = "slug"
        private const val INTRO = "intro"
        private const val HOW_IT_WORKS = "howItWorks"
        private const val SERVICE_IDS = "serviceIds"
        private const val LEAD_OWNER = "leadOwnerId"
        private const val NOTIFY = "notifyMemberIds"
    }
}
