package bg.taxfiller.filing.client

import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.HealthDataCatalogue
import bg.taxfiller.filing.model.HealthDataKeys
import bg.taxfiller.jurisdiction.DataCategory
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionPack
import org.yaml.snakeyaml.Yaml
import java.util.concurrent.ConcurrentHashMap

/**
 * [HealthDataCatalogue] from the packs' own marks (V35), read from the bundled pack of the case's jurisdiction
 * ([BundledPacks]): the questions of `questions.yaml` with `dataCategory: health` and their `noneValues`, and the fields
 * of the `details` group of `details.yaml` with `dataCategory: health` and the none values of their type (a pack without
 * `details.yaml` has no health details), and the document types of `documents.yaml` with `dataCategory: health` (a pack
 * without the file or a mark has none). A jurisdiction without a bundled pack has none (no case of it can be served).
 * Read once per pack checksum: a pack is immutable.
 */
class PackHealthData(
    private val packs: BundledPacks,
) : HealthDataCatalogue {
    private val byChecksum = ConcurrentHashMap<String, HealthDataKeys>()

    override fun of(jurisdiction: EngineJurisdiction): HealthDataKeys {
        val pack = pack(jurisdiction) ?: return HealthDataKeys()
        return byChecksum.computeIfAbsent(pack.checksum) { HealthDataKeys(answers(pack), details(pack), documentTypes(pack)) }
    }

    private fun pack(jurisdiction: EngineJurisdiction): JurisdictionPack? =
        try {
            packs.current(JurisdictionKey.of(jurisdiction.country, jurisdiction.taxYear))
        } catch (_: IllegalArgumentException) {
            null
        }

    /** The health questions of `questions.yaml` with their none values. */
    private fun answers(pack: JurisdictionPack): Map<String, Set<String>> {
        val root =
            load(pack, QUESTIONS)
                ?: throw IllegalStateException("${pack.header.key} ${pack.header.version} has no $QUESTIONS")
        val questions = (root["questions"] as? List<*>).orEmpty().filterIsInstance<Map<*, *>>()
        return questions
            .filter { isHealth(it["dataCategory"]) }
            .associate { q -> q["key"].toString() to (q["noneValues"] as? List<*>).orEmpty().map { it.toString() }.toSet() }
    }

    /** The health fields of the `details` group of `details.yaml` with the none values of their type. */
    private fun details(pack: JurisdictionPack): Map<String, Set<String>> {
        val root = load(pack, DetailsSchema.FILE) ?: return emptyMap()
        val group = DetailsSchema.fromMap(root).field(DETAILS_GROUP) ?: return emptyMap()
        return group.fields
            .filter { it.dataCategory == DataCategory.HEALTH }
            .associate { it.key to it.noneValues }
    }

    /** The document types of `documents.yaml` that are health data as a whole. */
    private fun documentTypes(pack: JurisdictionPack): Set<String> {
        val root = load(pack, DOCUMENTS) ?: return emptySet()
        return (root["documents"] as? List<*>)
            .orEmpty()
            .filterIsInstance<Map<*, *>>()
            .filter { isHealth(it["dataCategory"]) }
            .map { it["docType"].toString() }
            .toSet()
    }

    private fun isHealth(category: Any?): Boolean = category?.toString() == DataCategory.HEALTH.id

    private fun load(
        pack: JurisdictionPack,
        file: String,
    ): Map<*, *>? {
        val bytes = pack.read(file) ?: return null
        val root = Yaml().load<Any?>(bytes.inputStream().reader(Charsets.UTF_8))
        require(root is Map<*, *>) { "$file must be a map" }
        return root
    }

    private companion object {
        const val QUESTIONS = "questions.yaml"
        const val DOCUMENTS = "documents.yaml"

        /** The group of `details.yaml` that holds the computation details (keys of the details API's `details`). */
        const val DETAILS_GROUP = "details"
    }
}
