package bg.taxfiller.jurisdiction

/**
 * The neutral field types of a details schema (`details.yaml`, CY10). A country adds its own checks through
 * [DetailField.identifier], [DetailField.validator] and [DetailField.requiredWhen], which its [DetailsRules] evaluate.
 */
enum class DetailFieldType(
    val id: String,
) {
    TEXT("text"),
    NAME("name"),
    IDENTIFIER("identifier"),
    DATE("date"),
    EMAIL("email"),
    PHONE("phone"),
    CHOICE("choice"),
    BOOLEAN("boolean"),
    COUNT("count"),
    MONEY("money"),

    /** An object of named [DetailField.fields]; given or not as a whole. */
    GROUP("group"),

    /** A list of objects, each with the [DetailField.fields]; at most [DetailField.maxItems]. */
    LIST("list"),
    ;

    /** True for the types that hold other fields. */
    val nested: Boolean get() = this == GROUP || this == LIST

    /** Lookup by the id written in the schema. */
    companion object {
        fun of(id: String): DetailFieldType =
            entries.firstOrNull { it.id == id } ?: throw IllegalArgumentException("details.yaml: unknown field type '$id'")
    }
}

/**
 * A category of personal data a pack marks on a question (`questions.yaml`) or a details field (`details.yaml`), written
 * as `dataCategory: <id>` (V35). Services treat marked data by the category's rule: [HEALTH] is special-category data
 * (Art. 9 GDPR) that filing-service stores and uses only with the person's `health_data` consent (V13), except a value
 * that says "none". The set is closed: a pack naming another category is refused.
 */
enum class DataCategory(
    val id: String,
) {
    HEALTH("health"),
    ;

    /** Lookup by the id written in the pack. */
    companion object {
        fun of(id: String): DataCategory =
            entries.firstOrNull { it.id == id } ?: throw IllegalArgumentException("unknown data category '$id'")
    }
}

/**
 * One field of the person's details. [required] at the top level means "needed before the return is finished" (a
 * missing entry, not a refusal of a partial save); inside a group or a list item it means "needed whenever the group or
 * item is given". [requiredWhen] names a condition only the country adapter knows (for example "the personal number is
 * not a citizen's number"); [validator] names a country check beyond the type (for example "a domestic bank account").
 * [sealed] fields are stored only encrypted (filing-service's sealed details document). [dataCategory] marks the field
 * as a category of personal data with its own rule (V35); its [noneValues] follow from the type.
 */
data class DetailField(
    val key: String,
    val type: DetailFieldType,
    val required: Boolean = false,
    val requiredWhen: String? = null,
    val identifier: IdentifierKind? = null,
    val validator: String? = null,
    val options: List<String> = emptyList(),
    val pattern: String? = null,
    val maxLength: Int? = null,
    val maxItems: Int? = null,
    val sealed: Boolean = false,
    val fields: List<DetailField> = emptyList(),
    val dataCategory: DataCategory? = null,
) {
    init {
        require(key.isNotBlank()) { "details.yaml: a field needs a key" }
        require((type == DetailFieldType.IDENTIFIER) == (identifier != null)) { "details.yaml: $key: identifier goes with type identifier" }
        require((type == DetailFieldType.CHOICE) == options.isNotEmpty()) { "details.yaml: $key: options go with type choice" }
        require(type.nested == fields.isNotEmpty()) { "details.yaml: $key: fields go with type group or list" }
        require(maxItems == null || type == DetailFieldType.LIST) { "details.yaml: $key: maxItems goes with type list" }
        require(fields.map { it.key }.toSet().size == fields.size) { "details.yaml: $key: two fields with one key" }
        pattern?.let { Regex(it) }
    }

    /** The field of this group or list with [key], or null. */
    fun field(key: String): DetailField? = fields.firstOrNull { it.key == key }

    /**
     * The values of a marked field that say "none" and so hold no data of its category: `0` for a count or an amount,
     * `false` for a yes/no; none for any other type (every value of it is data of the category).
     */
    val noneValues: Set<String>
        get() =
            when (type) {
                DetailFieldType.COUNT, DetailFieldType.MONEY -> setOf("0")
                DetailFieldType.BOOLEAN -> setOf("false")
                else -> emptySet()
            }
}

/**
 * The details schema of one pack (`details.yaml`): which details a return of the jurisdiction asks for, their types
 * and the country checks. [schemaVersion] is recorded with every sealed details document written with it, so a
 * document of an older schema can be upgraded on read. Parsed from the already loaded YAML ([fromMap]): this library
 * reads no file format itself.
 */
data class DetailsSchema(
    val schemaVersion: Int,
    val fields: List<DetailField>,
) {
    init {
        require(schemaVersion >= 1) { "details.yaml: schemaVersion must be 1 or more" }
        require(fields.map { it.key }.toSet().size == fields.size) { "details.yaml: two fields with one key" }
    }

    /** The top-level field with [key], or null. */
    fun field(key: String): DetailField? = fields.firstOrNull { it.key == key }

    /** Reading the schema from the YAML document as a map. */
    companion object {
        /** The pack file that holds the schema. */
        const val FILE = "details.yaml"

        /** The schema from the root map of `details.yaml`; a malformed one fails with [IllegalArgumentException]. */
        fun fromMap(root: Map<*, *>): DetailsSchema {
            val version = root["schemaVersion"] as? Int ?: throw IllegalArgumentException("details.yaml: schemaVersion must be a number")
            return DetailsSchema(version, fieldsOf(root["fields"], "fields"))
        }

        private fun fieldsOf(
            node: Any?,
            where: String,
        ): List<DetailField> {
            require(node is Map<*, *>) { "details.yaml: $where must be a map of fields" }
            return node.entries.map { (key, spec) -> fieldOf(key.toString(), spec) }
        }

        private fun fieldOf(
            key: String,
            spec: Any?,
        ): DetailField {
            require(spec is Map<*, *>) { "details.yaml: $key must be a map" }
            val type = DetailFieldType.of(spec["type"]?.toString() ?: throw IllegalArgumentException("details.yaml: $key needs a type"))
            return DetailField(
                key = key,
                type = type,
                required = spec["required"] == true,
                requiredWhen = spec["requiredWhen"]?.toString(),
                identifier = spec["identifier"]?.let { identifierOf(key, it.toString()) },
                validator = spec["validator"]?.toString(),
                options = (spec["options"] as? List<*>)?.map { it.toString() }.orEmpty(),
                pattern = spec["pattern"]?.toString(),
                maxLength = spec["maxLength"] as? Int,
                maxItems = spec["maxItems"] as? Int,
                sealed = spec["sealed"] == true,
                fields = if (type.nested) fieldsOf(spec["fields"], "$key.fields") else emptyList(),
                dataCategory = spec["dataCategory"]?.let { categoryOf(key, it.toString()) },
            )
        }

        private fun categoryOf(
            key: String,
            id: String,
        ): DataCategory =
            DataCategory.entries.firstOrNull { it.id == id }
                ?: throw IllegalArgumentException("details.yaml: $key: unknown data category '$id'")

        private fun identifierOf(
            key: String,
            id: String,
        ): IdentifierKind =
            IdentifierKind.entries.firstOrNull { it.fieldType == id }
                ?: throw IllegalArgumentException("details.yaml: $key: unknown identifier kind '$id'")
    }
}
