package bg.taxfiller.engine.model

import bg.taxfiller.jurisdiction.CountryCode
import java.time.Duration

/**
 * The per-country feature flags `jurisdiction.<cc>_enabled` (CY07): off hides a country's packs from
 * `GET /v1/jurisdictions` (a test country stays invisible to users while it is tested). Evaluated for the caller, so an
 * allow list or a role can show it to testers. A country without a flag in the registry is hidden.
 */
fun interface JurisdictionFlags {
    fun enabled(
        country: CountryCode,
        subject: String?,
        roles: Set<String>,
    ): Boolean

    companion object {
        /** The flag key of a country: `jurisdiction.bg_enabled` (flag keys are lower case `area.behaviour`). */
        fun key(country: CountryCode): String = "jurisdiction.${country.value.lowercase()}_enabled"
    }
}

/** Settings of the registry (`taxfiller.engine.registry`). */
data class RegistrySettings(
    /** Status a pack built into the image gets when it is registered at start (`open`; `draft` waits for an admin). */
    val seedStatus: PackStatus,
    /** The country whose newest open year is the default jurisdiction. */
    val defaultCountry: CountryCode,
    /** How long a served pack's status is cached per instance before the registry is read again. */
    val cacheFor: Duration,
)
