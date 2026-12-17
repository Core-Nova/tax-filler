package bg.taxfiller.jurisdiction

/** The stable error codes of jurisdiction selection, as the contracts list them (CY01). */
object JurisdictionErrorCodes {
    /** No adapter serves the requested country and tax year. */
    const val NOT_SUPPORTED = "jurisdiction_not_supported"

    /** The jurisdiction is supported, but its pack is not open (draft, closed, retired or hidden by a flag). */
    const val NOT_OPEN = "jurisdiction_not_open"
}

/**
 * No adapter serves [key]: an unknown country, or a known country for a tax year outside its adapter's range. The
 * message is the stable [code]; a service maps it to its own error response (a 404 or 422 with that code).
 */
class JurisdictionNotSupportedException(
    val key: JurisdictionKey,
) : RuntimeException(JurisdictionErrorCodes.NOT_SUPPORTED) {
    /** The stable error code. */
    val code: String = JurisdictionErrorCodes.NOT_SUPPORTED
}

/**
 * The adapters on the class path cannot form a registry (two adapters for one country and year, an empty year range)
 * or an adapter does not serve a pack's requirement. A deployment error, never a user error: the service must not start.
 */
class JurisdictionConfigurationException(
    message: String,
) : IllegalStateException(message)
