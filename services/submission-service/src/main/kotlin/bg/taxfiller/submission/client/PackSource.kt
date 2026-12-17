package bg.taxfiller.submission.client

import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionPack

/**
 * The rule packs this service reads texts from (the printed return's title, footer and file name, CY15). Bundled today
 * ([BundledPackSource]); the pack registry of tax-engine (CY07) can serve them later behind the same interface.
 */
interface PackSource {
    /** The current released pack of [key]; [IllegalArgumentException] when the service has none for it. */
    fun current(key: JurisdictionKey): JurisdictionPack
}
