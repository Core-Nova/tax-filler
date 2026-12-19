package taxfiller

import org.yaml.snakeyaml.Yaml
import java.io.File

/** The coverage minimums (percent) Kover enforces for one module. */
data class CoverageMinimum(val lines: Int, val branches: Int)

/**
 * TP03: the one place the Kotlin coverage thresholds come from, docs/engineering/service-types.yaml. The type of a module
 * is its line in `folders:` (the Gradle path `:services:x` is the folder `services/x`); the minimum is the `coverage:`
 * line of that type, unless the folder is listed in `coverage-exceptions:` (a measured figure below the type's minimum,
 * recorded rather than lowering the type; it may only be raised). A module without a type (tools) has no rule.
 */
object CoverageMinimums {
    @Suppress("UNCHECKED_CAST")
    fun forProject(repoRoot: File, projectPath: String): CoverageMinimum? {
        val table = Yaml().load<Map<String, Any?>>(File(repoRoot, "docs/engineering/service-types.yaml").readText())
        val folder = projectPath.trim(':').replace(':', '/')
        val type = (table["folders"] as Map<String, String>)[folder] ?: return null
        val minimum = (table["coverage"] as Map<String, Map<String, Int>>)[type]
            ?: return null // types without a measured module yet have no Kotlin rule
        val exception = (table["coverage-exceptions"] as? Map<String, Map<String, Any>>)?.get(folder)
        return CoverageMinimum(
            lines = (exception?.get("lines") as? Int) ?: minimum.getValue("lines"),
            branches = (exception?.get("branches") as? Int) ?: minimum.getValue("branches"),
        )
    }
}
