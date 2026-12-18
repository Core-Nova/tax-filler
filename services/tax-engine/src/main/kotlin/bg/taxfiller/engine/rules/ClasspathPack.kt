package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.PackHeader

/**
 * A rule pack on the classpath (`rulepacks/<country>/<year>/`) as libs/jurisdiction's [JurisdictionPack]: what a country
 * adapter sees of it. Immutable; files are read on demand and the adapter keeps what it parsed (packs never change
 * while the service runs). The pack registry (CY07) decides whether it is served; loading published bundles of other
 * versions comes with pinned cases (CY09).
 */
class ClasspathPack(
    override val header: PackHeader,
    override val checksum: String,
) : JurisdictionPack {
    override fun read(path: String): ByteArray? =
        ClasspathPack::class.java.getResourceAsStream(header.key.file(path))?.use { it.readBytes() }
}
