package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.DetailsRules
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.FieldProblem
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.IdentifierValidator
import bg.taxfiller.jurisdiction.JurisdictionPack
import org.yaml.snakeyaml.Yaml
import java.util.concurrent.ConcurrentHashMap

/**
 * The Bulgarian details checks beyond field types. With the pack's `details.yaml` (CY10, from BG/2026 2026.0.19) the
 * field types, identifier kinds, choices and the Bulgarian conditions come from the schema ([SchemaDetailsCheck]).
 * A pack without one (an older release) is checked as before CY10: a field is an identifier by its key, `egn` or
 * ending in `_egn` a personal number (ЕГН or ЛНЧ), `eik` / `_eik` a company number, `iban` / `_iban` a bank account;
 * nested maps and lists are walked, so a child's number is reported as `children[1].egn`. Problems carry the path and a
 * code, never the value.
 */
class BgDetailsRules(
    private val identifiers: List<IdentifierValidator> = BgIdentifier.all(),
) : DetailsRules {
    private val bySchema = SchemaDetailsCheck(identifiers)

    /** Parsed schemas by pack checksum: a pack is immutable, so its schema is read once. */
    private val schemas = ConcurrentHashMap<String, Schema>()

    override fun validate(
        pack: JurisdictionPack,
        details: Map<String, Any?>,
    ): List<FieldProblem> {
        val schema = schemas.computeIfAbsent(pack.checksum) { Schema(schemaOf(pack)) }.value
        return if (schema != null) bySchema.problems(schema, details) else problems("", details)
    }

    private fun schemaOf(pack: JurisdictionPack): DetailsSchema? =
        pack.read(DetailsSchema.FILE)?.let { bytes ->
            val root = Yaml().load<Any?>(bytes.inputStream().reader(Charsets.UTF_8))
            require(root is Map<*, *>) { "${DetailsSchema.FILE} must be a map" }
            DetailsSchema.fromMap(root)
        }

    private fun problems(
        prefix: String,
        value: Any?,
    ): List<FieldProblem> =
        when (value) {
            is Map<*, *> -> value.entries.flatMap { (k, v) -> problems(join(prefix, k.toString()), v) }
            is List<*> -> value.flatMapIndexed { i, v -> problems("$prefix[$i]", v) }
            is String -> listOfNotNull(check(prefix, value))
            else -> emptyList()
        }

    private fun check(
        path: String,
        value: String,
    ): FieldProblem? {
        if (value.isBlank()) return null
        val kind = kindOf(path.substringAfterLast('.').substringBefore('[')) ?: return null
        val valid = identifiers.filter { it.kind == kind }.any { it.check(value) is IdentifierCheck.Valid }
        return if (valid) null else FieldProblem(path, "invalid_${kind.fieldType}")
    }

    private fun kindOf(key: String): IdentifierKind? =
        SUFFIXES.entries.firstOrNull { (suffix, _) -> key == suffix || key.endsWith("_$suffix") }?.value

    private fun join(
        prefix: String,
        key: String,
    ): String = if (prefix.isEmpty()) key else "$prefix.$key"

    /** A cache entry: the schema, or null for a pack without one (a map cannot hold null values). */
    private class Schema(
        val value: DetailsSchema?,
    )

    private companion object {
        val SUFFIXES = mapOf("egn" to IdentifierKind.PERSONAL_ID, "eik" to IdentifierKind.COMPANY_ID, "iban" to IdentifierKind.IBAN)
    }
}
