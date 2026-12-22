package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.PublicFirmPage
import bg.taxfiller.practice.model.PublicPage
import bg.taxfiller.practice.model.SlugTakenException
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.BrandingStore
import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.practice.repository.PublicPageStore
import bg.taxfiller.records.IfMatch
import bg.taxfiller.web.NotFoundException
import org.springframework.dao.DuplicateKeyException
import java.time.Clock
import java.util.UUID

/** What the public page reads besides its own table: the firm's branding, the members seen active and the flags. */
data class PublicPageParts(
    val store: PublicPageStore,
    val branding: BrandingStore,
    val members: MemberDirectory,
    val flags: FeatureFlags,
)

/**
 * A firm's public page (AF56, flag `portal.public_page`; off: 404): members read it with `firm.read`, set it with
 * `firm.manage` and `If-Match` once it exists. An open page needs an address (`slug`, unique across firms: 409
 * `slug_taken`); its services must be live catalogue services (400 `service_not_live`), its lead owner and the members to
 * tell members seen active, by identity's member events or by their own token (400 `not_member`). The tokenless read finds the firm by the address and shows only an open page
 * of a firm with the flag on, with its live services and, when the firm has portal branding on, its name, colour and logo.
 */
class PublicPageService(
    private val parts: PublicPageParts,
    private val transactions: FirmTransactions,
    private val clock: Clock,
) {
    private val store = parts.store

    fun read(caller: Caller): PublicPage {
        requireOn(caller.firmId)
        return transactions.inFirm(caller.firmId) { store.find(caller.firmId) }
    }

    fun update(
        caller: Caller,
        change: PublicPage,
        ifMatch: String?,
    ): PublicPage {
        requireOn(caller.firmId)
        return try {
            transactions.inFirm(caller.firmId) {
                val current = store.find(caller.firmId)
                if (current.version > 0) IfMatch.require(ifMatch, current.version)
                val page = checked(caller.firmId, current, change)
                store.save(caller.firmId, page, clock.instant(), caller.actorId)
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
            val page = store.find(firmId).takeIf { it.enabled } ?: throw NotFoundException()
            val branding = if (withBranding) parts.branding.find(firmId).takeIf { it.version > 0 } else null
            val services = store.liveServices(firmId, page.serviceIds)
            PublicFirmPage(firmId, page, branding, services, parts.flags.enabled(FeatureFlags.SELF_SIGNUP, firm, emptySet()))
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
                .takeIf { it.enabled }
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

    private fun textProblems(
        field: String,
        texts: Map<String, String>,
    ): List<FieldProblem> =
        texts.mapNotNull { (language, text) ->
            when {
                language !in LANGUAGES -> FieldProblem("$field.$language", "invalid")
                text.length > MAX_TEXT -> FieldProblem("$field.$language", "too_long")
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
        private const val SLUG_FIELD = "slug"
        private const val INTRO = "intro"
        private const val HOW_IT_WORKS = "howItWorks"
        private const val SERVICE_IDS = "serviceIds"
        private const val LEAD_OWNER = "leadOwnerId"
        private const val NOTIFY = "notifyMemberIds"
    }
}
