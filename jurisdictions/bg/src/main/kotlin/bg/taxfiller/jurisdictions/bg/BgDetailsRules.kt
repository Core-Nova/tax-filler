package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.DetailsRules
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.IdentifierValidator
import bg.taxfiller.jurisdiction.JurisdictionPack
import org.yaml.snakeyaml.Yaml
import java.util.concurrent.ConcurrentHashMap

/**
 * The Bulgarian details checks (CY10, filing-service's only details validation since CY11): the field types, identifier
 * kinds, choices and the Bulgarian conditions come from the pack's `details.yaml` ([SchemaDetailsCheck]), then the
 * rules between fields ([BgCrossChecks]). Every BG pack a service is served since BG/2026 2026.0.19 and BG/2025 2025.1.1
 * has the file; a pack without it is a deployment error ([IllegalStateException]). Problems carry the path and the
 * details API's code ([BgDetailsCodes]), never the value.
 */
class BgDetailsRules(
    private val identifiers: List<IdentifierValidator> = BgIdentifier.all(),
) : DetailsRules {
    private val bySchema = SchemaDetailsCheck(identifiers)

    /** Parsed schemas by pack checksum: a pack is immutable, so its schema is read once. */
    private val schemas = ConcurrentHashMap<String, DetailsSchema>()

    override fun validate(
        pack: JurisdictionPack,
        details: Map<String, Any?>,
    ): List<FieldProblem> {
        val schema = schemas.computeIfAbsent(pack.checksum) { schemaOf(pack) }
        val taxYear = pack.header.key.taxYear
        return bySchema.problems(schema, details) + BgCrossChecks.problems(details, schema.field(CHILDREN)?.maxItems, taxYear)
    }

    private fun schemaOf(pack: JurisdictionPack): DetailsSchema {
        val bytes =
            pack.read(DetailsSchema.FILE)
                ?: throw IllegalStateException("${pack.header.key} ${pack.header.version} has no ${DetailsSchema.FILE}")
        val root = Yaml().load<Any?>(bytes.inputStream().reader(Charsets.UTF_8))
        require(root is Map<*, *>) { "${DetailsSchema.FILE} must be a map" }
        return DetailsSchema.fromMap(root)
    }

    private companion object {
        const val CHILDREN = "children"
    }
}
