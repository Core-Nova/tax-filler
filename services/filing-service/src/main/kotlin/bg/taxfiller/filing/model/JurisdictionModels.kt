package bg.taxfiller.filing.model

/**
 * One served pack of tax-engine's registry (`GET /v1/jurisdictions`, CY07): a country and tax year with the pack version
 * the engine serves, its currency and whether new cases may start there (`open`) or only existing ones go on (`closed`).
 */
data class RegisteredJurisdiction(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val status: String,
    val currency: String,
) {
    val isOpen: Boolean get() = status == STATUS_OPEN

    companion object {
        const val STATUS_OPEN = "open"
    }
}

/** The registry as one caller sees it (country flags apply) and its default: the newest open year of the default country. */
data class JurisdictionList(
    val jurisdictions: List<RegisteredJurisdiction>,
    val default: EngineJurisdiction?,
) {
    fun find(
        country: String,
        taxYear: Int,
    ): RegisteredJurisdiction? = jurisdictions.firstOrNull { it.country == country && it.taxYear == taxYear }

    fun knows(country: String): Boolean = jurisdictions.any { it.country == country }

    /** The newest open year of [country], or null when none is open. */
    fun newestOpen(country: String): RegisteredJurisdiction? =
        jurisdictions.filter { it.country == country && it.isOpen }.maxByOrNull { it.taxYear }
}

/**
 * Reads tax-engine's registry with the caller's token. Throws [bg.taxfiller.filing.client.EngineUnavailableException] when
 * the engine cannot answer: there is no built-in fallback list (a stale or invented year would open cases the registry
 * never allowed).
 */
fun interface JurisdictionSource {
    fun list(
        /** Whose view it is (token `sub`): the country flags are decided per caller, so a cache keys on it. */
        subject: String,
        bearerToken: String,
    ): JurisdictionList
}

/** What a new case is opened with: its jurisdiction and the pack version and currency pinned from the registry (CY09). */
data class NewCase(
    val country: String,
    val taxYear: Int,
    val packVersion: String,
    val currency: String,
) {
    companion object {
        fun of(registered: RegisteredJurisdiction) =
            NewCase(registered.country, registered.taxYear, registered.packVersion, registered.currency)
    }
}
