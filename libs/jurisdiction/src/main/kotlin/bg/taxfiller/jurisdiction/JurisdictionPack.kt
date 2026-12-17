package bg.taxfiller.jurisdiction

import java.time.LocalDate
import java.util.Currency

/**
 * The header of a jurisdiction pack (pack.yaml): which jurisdiction and version it is, its money and languages, its
 * filing deadline and the adapter it needs. Money in every computation of the pack is in [currency]; no adapter or
 * service picks a currency of its own.
 */
data class PackHeader(
    val key: JurisdictionKey,
    /** The pack version, for example "2026.0.12". */
    val version: String,
    val currency: Currency,
    /** Language codes the pack's texts are written in; the first is the pack's own language. */
    val languages: List<String>,
    /** The statutory filing deadline of the year, when the pack states one. */
    val filingDeadline: LocalDate?,
    /** The adapter the pack needs, for example `bg@^3` (see [AdapterRequirement]). */
    val adapter: AdapterRequirement,
) {
    init {
        require(version.isNotBlank()) { "a pack needs a version" }
        require(languages.isNotEmpty()) { "a pack needs at least one language" }
    }
}

/**
 * One published jurisdiction pack as an adapter sees it: its [header], its checksum and read access to its files
 * (`questions.yaml`, `parameters.yaml`, `form.yaml`, ...). The core loads and verifies packs; adapters only read them.
 * Implementations are immutable and safe to share between threads.
 */
interface JurisdictionPack {
    /** The pack header. */
    val header: PackHeader

    /** SHA-256 (hex) over the pack's files, as returned next to every result computed with it. */
    val checksum: String

    /** The bytes of the file at [path], relative to the pack root (for example `parameters.yaml`); null when absent. */
    fun read(path: String): ByteArray?
}
