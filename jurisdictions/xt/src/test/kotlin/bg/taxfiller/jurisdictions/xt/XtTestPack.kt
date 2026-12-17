package bg.taxfiller.jurisdictions.xt

import bg.taxfiller.jurisdiction.AdapterRequirement
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.PackHeader
import org.yaml.snakeyaml.Yaml
import java.time.LocalDate
import java.util.Currency

/** The XT pack of this module's resources (`rulepacks/XT/2026`), read the way a service hands a pack to an adapter. */
object XtTestPack : JurisdictionPack {
    private const val DIR = "/rulepacks/XT/2026"

    override val header: PackHeader by lazy {
        val yaml: Map<String, Any?> = Yaml().load(read("pack.yaml")!!.toString(Charsets.UTF_8))
        val adapter = yaml["adapter"] as Map<*, *>
        PackHeader(
            key = JurisdictionKey.of(yaml["country"].toString(), yaml["year"].toString().toInt()),
            version = yaml["version"].toString(),
            currency = Currency.getInstance(yaml["currency"].toString()),
            languages = (yaml["languages"] as List<*>).map { it.toString() },
            filingDeadline = LocalDate.parse(yaml["deadline"].toString()),
            adapter = AdapterRequirement.parse("${adapter["id"]}@${adapter["range"]}"),
        )
    }

    override val checksum: String = "xt-test"

    override fun read(path: String): ByteArray? = XtTestPack::class.java.getResourceAsStream("$DIR/$path")?.use { it.readAllBytes() }
}
