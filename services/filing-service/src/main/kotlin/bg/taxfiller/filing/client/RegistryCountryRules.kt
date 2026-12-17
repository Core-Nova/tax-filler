package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.CountryRules
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.Identifiers
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionNotSupportedException
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.yaml.snakeyaml.Yaml
import java.util.concurrent.ConcurrentHashMap

/**
 * [CountryRules] from the country adapters (`JurisdictionRegistry`, CY11) and the bundled packs ([BundledPacks]): the
 * adapter's [DetailsRules][bg.taxfiller.jurisdiction.DetailsRules] with the current pack of the case's year, and the
 * adapter's identifier validators. A country or year that no adapter or bundled pack serves is 400
 * `jurisdiction_not_supported`.
 */
class RegistryCountryRules(
    private val registry: JurisdictionRegistry,
    private val packs: BundledPacks,
) : CountryRules {
    /** Parsed schemas by pack checksum: a pack is immutable, so its schema is read once. */
    private val schemas = ConcurrentHashMap<String, DetailsSchema>()

    override fun schema(jurisdiction: EngineJurisdiction): DetailsSchema {
        val pack = pack(key(jurisdiction))
        return schemas.computeIfAbsent(pack.checksum) { parse(pack) }
    }

    override fun detailsProblems(
        jurisdiction: EngineJurisdiction,
        details: Map<String, Any?>,
    ): List<FieldProblem> {
        val key = key(jurisdiction)
        val rules = supported { registry.detailsRules(key) }
        return rules.validate(pack(key), details)
    }

    override fun identifiers(jurisdiction: EngineJurisdiction): Identifiers {
        val key = key(jurisdiction)
        supported { registry.module(key) }
        return RegistryIdentifiers(registry, key)
    }

    private fun pack(key: JurisdictionKey): JurisdictionPack = supported { packs.current(key) }

    private fun key(jurisdiction: EngineJurisdiction): JurisdictionKey =
        supported { JurisdictionKey.of(jurisdiction.country, jurisdiction.taxYear) }

    private fun parse(pack: JurisdictionPack): DetailsSchema {
        val bytes =
            pack.read(DetailsSchema.FILE)
                ?: throw IllegalStateException("${pack.header.key} ${pack.header.version} has no ${DetailsSchema.FILE}")
        val root = Yaml().load<Any?>(bytes.inputStream().reader(Charsets.UTF_8))
        require(root is Map<*, *>) { "${DetailsSchema.FILE} must be a map" }
        return DetailsSchema.fromMap(root)
    }

    private fun <T> supported(block: () -> T): T =
        try {
            block()
        } catch (_: JurisdictionNotSupportedException) {
            throw notSupported()
        } catch (_: IllegalArgumentException) {
            throw notSupported()
        }

    private fun notSupported() =
        ProblemException(HttpStatus.BAD_REQUEST, "jurisdiction_not_supported", "Returns for this country are not supported")

    /** One country's schemes, asked of its adapter each time (they are stateless and cheap). */
    private class RegistryIdentifiers(
        private val registry: JurisdictionRegistry,
        private val key: JurisdictionKey,
    ) : Identifiers {
        override fun normalise(
            kind: IdentifierKind,
            raw: String,
        ): String? = registry.identifierValidators(key, kind).firstNotNullOfOrNull { (it.check(raw) as? IdentifierCheck.Valid)?.normalised }

        override fun scheme(
            kind: IdentifierKind,
            value: String,
        ): String? = registry.identifierValidators(key, kind).firstOrNull { it.check(value) is IdentifierCheck.Valid }?.scheme
    }
}
