package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.AccentContrast
import bg.taxfiller.practice.model.Branding
import bg.taxfiller.practice.model.BrandingChange
import bg.taxfiller.practice.model.BrandingLogo
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.LogoRules
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.BrandingStamp
import bg.taxfiller.practice.repository.BrandingStore
import bg.taxfiller.web.NotFoundException
import java.security.MessageDigest
import java.time.Clock
import java.util.HexFormat
import java.util.UUID

/**
 * A firm's portal branding (AF27, flag `firm.portal_branding`): members read and set it, the portal and the invitation
 * landing read it without a token. The accent colour must leave a text colour with WCAG AA contrast ([AccentContrast]);
 * the logo is a small PNG or JPEG checked from its bytes ([LogoRules]). Off, every route answers 404.
 */
class BrandingService(
    private val store: BrandingStore,
    private val transactions: FirmTransactions,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    /** The caller's firm's branding. */
    fun read(caller: Caller): Branding {
        requireOn(caller.firmId.toString(), caller.principal.wsRoles)
        return transactions.inFirm(caller.firmId) { store.find(caller.firmId) }
    }

    /** Sets the name and the colour; a colour without an AA text colour is 400 `low_contrast` on `accentColour`. */
    fun update(
        caller: Caller,
        change: BrandingChange,
    ): Branding {
        requireOn(caller.firmId.toString(), caller.principal.wsRoles)
        val name = change.displayName?.trim()?.ifEmpty { null }
        val accent = change.accent?.lowercase()
        val onAccent = accent?.let { onColourOf(it) }
        val branding = Branding(name, accent, onAccent, null, 0, null)
        return transactions.inFirm(caller.firmId) { store.saveText(caller.firmId, branding, stampOf(caller)) }
    }

    /** Stores a logo after [LogoRules]; a refusal is 400 on `data` (or `contentType` for a type other than PNG or JPEG). */
    fun setLogo(
        caller: Caller,
        contentType: String,
        bytes: ByteArray,
    ): Branding {
        requireOn(caller.firmId.toString(), caller.principal.wsRoles)
        val problem = LogoRules.problemOf(contentType, bytes)
        if (problem != null) throw ValidationFailedException(if (problem == "unsupported_type") "contentType" else "data", problem)
        val logo = BrandingLogo(contentType, bytes, sha256(bytes))
        return transactions.inFirm(caller.firmId) { store.saveLogo(caller.firmId, logo, stampOf(caller)) }
    }

    fun removeLogo(caller: Caller): Branding {
        requireOn(caller.firmId.toString(), caller.principal.wsRoles)
        return transactions.inFirm(caller.firmId) { store.saveLogo(caller.firmId, null, stampOf(caller)) }
    }

    /**
     * The branding shown to the firm's clients and on its invitation landing, read with no token: 404 while the firm
     * has `firm.practice` or `firm.portal_branding` off, and 404 when it set nothing, so an unknown firm and a firm
     * without branding look alike.
     */
    fun publicView(firmId: UUID): Branding {
        val firm = firmId.toString()
        if (!flags.enabled(FeatureFlags.PRACTICE, firm, emptySet())) throw NotFoundException()
        requireOn(firm, emptySet())
        val branding = transactions.inFirm(firmId) { store.find(firmId) }
        if (branding.version == 0) throw NotFoundException()
        return branding
    }

    private fun requireOn(
        firmId: String,
        roles: Set<String>,
    ) {
        if (!flags.enabled(FeatureFlags.PORTAL_BRANDING, firmId, roles)) throw NotFoundException()
    }

    private fun onColourOf(accent: String): String {
        if (!AccentContrast.isHex(accent)) throw ValidationFailedException("accentColour", "invalid")
        return AccentContrast.onColourFor(accent) ?: throw ValidationFailedException("accentColour", "low_contrast")
    }

    private fun stampOf(caller: Caller) = BrandingStamp(clock.instant(), caller.actorId)

    private fun sha256(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
}
