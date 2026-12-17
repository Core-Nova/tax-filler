package bg.taxfiller.engine

import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.PackHeader

/**
 * A rule pack on the classpath (`rulepacks/<country>/<year>/`) as libs/jurisdiction's [JurisdictionPack]: what a country
 * adapter sees of it. Immutable; files are read on demand and the adapter keeps what it parsed (packs never change
 * while the service runs). The pack registry of CY07 replaces the classpath with published bundles.
 */
class ClasspathPack(
    override val header: PackHeader,
    override val checksum: String,
) : JurisdictionPack {
    override fun read(path: String): ByteArray? =
        ClasspathPack::class.java.getResourceAsStream(header.key.file(path))?.use { it.readBytes() }
}
