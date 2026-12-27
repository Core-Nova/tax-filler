package bg.taxfiller.submission.client

import bg.taxfiller.jurisdiction.AdapterRequirement
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.PackHeader
import bg.taxfiller.jurisdiction.PackScope
import com.fasterxml.jackson.databind.ObjectMapper
import org.yaml.snakeyaml.Yaml
import java.time.LocalDate
import java.util.Currency
import java.util.concurrent.ConcurrentHashMap

/**
 * The packs' files this service needs, bundled into its jar at build time from tax-engine's
 * `rulepacks/<country>/<year>/` (build.gradle.kts copies `pack.yaml`, `messages.yaml` and `history/manifest.json`), until
 * the pack registry (CY07) serves published bundles. The checksum is the released one from the manifest, or
 * `unreleased` when the current version is not in it. Immutable once read; safe to share between threads.
 */
class BundledPackSource(
    private val root: String = "/rulepacks",
) : PackSource {
    private val packs = ConcurrentHashMap<JurisdictionKey, JurisdictionPack>()

    override fun current(key: JurisdictionKey): JurisdictionPack = packs.computeIfAbsent(key, ::load)

    private fun load(key: JurisdictionKey): JurisdictionPack {
        val dir = "$root/${key.country.value}/${key.taxYear}"
        val header = header(requireNotNull(resource("$dir/pack.yaml")) { "no pack for $key" })
        require(header.key == key) { "the pack in $dir is ${header.key}" }
        require(header.scope == PackScope.FULL) { "no annual return for $key yet" }
        return BundledPack(header, checksum(dir, header.version), dir)
    }

    private fun header(bytes: ByteArray): PackHeader {
        val yaml: Map<String, Any?> = Yaml().load(bytes.toString(Charsets.UTF_8))
        val adapter = yaml["adapter"] as? Map<*, *> ?: throw IllegalArgumentException("pack.yaml has no adapter")
        return PackHeader(
            key = JurisdictionKey.of(yaml["country"].toString(), yaml["year"].toString().toInt()),
            version = yaml["version"].toString(),
            currency = Currency.getInstance(yaml["currency"].toString()),
            languages = (yaml["languages"] as? List<*>).orEmpty().map { it.toString() },
            filingDeadline = yaml["deadline"]?.let { LocalDate.parse(it.toString()) },
            adapter = AdapterRequirement.parse("${adapter["id"]}@${adapter["range"]}"),
            scope = PackScope.of(yaml["scope"]?.toString()),
        )
    }

    private fun checksum(
        dir: String,
        version: String,
    ): String {
        val manifest = resource("$dir/history/manifest.json") ?: return UNRELEASED
        return ObjectMapper()
            .readTree(manifest)
            .path("versions")
            .path(version)
            .asText(UNRELEASED)
            .ifEmpty { UNRELEASED }
    }

    private class BundledPack(
        override val header: PackHeader,
        override val checksum: String,
        private val dir: String,
    ) : JurisdictionPack {
        override fun read(path: String): ByteArray? = resource("$dir/$path")
    }

    private companion object {
        const val UNRELEASED = "unreleased"

        fun resource(path: String): ByteArray? = BundledPackSource::class.java.getResourceAsStream(path)?.use { it.readAllBytes() }
    }
}
