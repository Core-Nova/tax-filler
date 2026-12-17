package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.AdapterRequirement
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.PackHeader
import org.yaml.snakeyaml.Yaml
import java.time.LocalDate
import java.util.Currency

/**
 * The real BG packs as the adapter sees them in tests: the files of `rulepacks/BG/<year>/` (copied from tax-engine's
 * resources into the test resources, see build.gradle.kts) behind [JurisdictionPack]. The header is read from
 * `pack.yaml`; the checksum is a fixed test value (tax-engine computes the real one).
 */
class TestPack(
    taxYear: Int,
) : JurisdictionPack {
    private val dir = "/rulepacks/BG/$taxYear"

    override val checksum: String = "test-BG-$taxYear"

    override val header: PackHeader = parseHeader(requireNotNull(read("pack.yaml")) { "no pack.yaml in $dir" })

    override fun read(path: String): ByteArray? = TestPack::class.java.getResourceAsStream("$dir/$path")?.use { it.readBytes() }

    private fun parseHeader(bytes: ByteArray): PackHeader {
        val yaml: Map<String, Any?> = Yaml().load(bytes.toString(Charsets.UTF_8))
        val adapter = yaml["adapter"] as Map<*, *>
        return PackHeader(
            key = JurisdictionKey.of(yaml["country"].toString(), yaml["year"].toString().toInt()),
            version = yaml["version"].toString(),
            currency = Currency.getInstance(yaml["currency"].toString()),
            languages = (yaml["languages"] as List<*>).map { it.toString() },
            filingDeadline = LocalDate.parse(yaml["deadline"].toString()),
            adapter = AdapterRequirement.parse("${adapter["id"]}@${adapter["range"]}"),
        )
    }
}

/** The packs the tests use. */
object TestPacks {
    /** BG/2026. */
    val bg2026: JurisdictionPack by lazy { TestPack(YEAR) }

    /** BG/2025 (CY20). */
    val bg2025: JurisdictionPack by lazy { TestPack(YEAR_2025) }

    /** The bytes of a file of BG/2026. */
    fun file(name: String): ByteArray = requireNotNull(bg2026.read(name)) { "no $name in BG/2026" }

    private const val YEAR = 2026
    private const val YEAR_2025 = 2025
}
