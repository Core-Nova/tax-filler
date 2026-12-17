package bg.taxfiller.jurisdictions.bg.form

/** A path in a form model that cannot be read or does not fit the computation: an authoring error of the pack. */
class FormPathException(
    message: String,
) : IllegalArgumentException(message)

/** One value a path reached, with the provenance refs of the list element it sits in (or of the root). */
data class Reached(
    val value: Any?,
    val refs: List<String>,
)

/** A `[field=VALUE]` filter on a list segment, kept so the pack check can compare the value with what exists. */
data class PathFilter(
    val field: String,
    val value: String,
)

/**
 * A small path language over the computation tree, written by hand because a pack file must not run code:
 * `name` reads a field, `name[]` goes through every element of a list, `name[field=VALUE]` through the
 * elements whose field equals VALUE, and segments are joined with dots. Nothing else is understood.
 */
class FormPath private constructor(
    val text: String,
    private val segments: List<Segment>,
) {
    private enum class Kind { FIELD, EACH, FILTER }

    private data class Segment(
        val name: String,
        val kind: Kind,
        val filter: PathFilter? = null,
    )

    /** True when the path can reach several values (it passes through a list). */
    val isMulti: Boolean get() = segments.any { it.kind != Kind.FIELD }

    /** True when the path goes through a list without a filter: such a row must be a total or a repeat. */
    val hasEach: Boolean get() = segments.any { it.kind == Kind.EACH }

    /** True when the last segment is a list step, so the path reaches elements and not field values. */
    val endsInList: Boolean get() = segments.last().kind != Kind.FIELD

    val filters: List<PathFilter> get() = segments.mapNotNull { it.filter }

    /**
     * Reads the path from [root]; every list step multiplies the result. [rootRefs] are used until an element
     * brings its own. With [anyFilterValue] a filter checks that its field exists but lets every element through
     * (the pack check reads a prototype whose values are not the ones the filters name).
     */
    fun resolve(
        root: Any?,
        rootRefs: List<String> = emptyList(),
        anyFilterValue: Boolean = false,
    ): List<Reached> {
        var current = listOf(Reached(root, rootRefs))
        for (segment in segments) {
            current = current.flatMap { step(it, segment, anyFilterValue) }
        }
        return current
    }

    private fun step(
        at: Reached,
        segment: Segment,
        anyFilterValue: Boolean,
    ): List<Reached> {
        val map =
            at.value as? Map<*, *> ?: throw FormPathException("'${segment.name}' is read from a value that is not an object in '$text'")
        if (!map.containsKey(segment.name)) throw FormPathException("unknown field '${segment.name}' in '$text'")
        val value = map[segment.name]
        if (segment.kind == Kind.FIELD) return listOf(Reached(value, at.refs))
        val items = value as? List<*> ?: throw FormPathException("'${segment.name}' is not a list in '$text'")
        return items.filter { matches(it, segment, anyFilterValue) }.map { Reached(it, refsOf(it) ?: at.refs) }
    }

    private fun matches(
        item: Any?,
        segment: Segment,
        anyFilterValue: Boolean,
    ): Boolean {
        val filter = segment.filter ?: return true
        val map = item as? Map<*, *> ?: throw FormPathException("a list element is not an object in '$text'")
        if (!map.containsKey(filter.field)) throw FormPathException("unknown filter field '${filter.field}' in '$text'")
        return anyFilterValue || map[filter.field]?.toString() == filter.value
    }

    private fun refsOf(item: Any?): List<String>? = (item as? Map<*, *>)?.get("refs")?.let { r -> (r as? List<*>)?.map { it.toString() } }

    companion object {
        private val NAME = Regex("^[A-Za-z][A-Za-z0-9]*$")
        private val LIST_STEP = Regex("^([A-Za-z][A-Za-z0-9]*)\\[([^\\]]*)]$")
        private val FILTER = Regex("^([A-Za-z][A-Za-z0-9]*)=([A-Za-z0-9_]+)$")

        fun parse(text: String): FormPath {
            if (text.isBlank()) throw FormPathException("empty path")
            return FormPath(text, text.split('.').map { segment(text, it) })
        }

        private fun segment(
            path: String,
            part: String,
        ): Segment {
            if (NAME.matches(part)) return Segment(part, Kind.FIELD)
            val step = LIST_STEP.matchEntire(part) ?: throw FormPathException("cannot read '$part' in '$path'")
            val inside = step.groupValues[2]
            if (inside.isEmpty()) return Segment(step.groupValues[1], Kind.EACH)
            val filter = FILTER.matchEntire(inside) ?: throw FormPathException("cannot read the filter '$inside' in '$path'")
            return Segment(step.groupValues[1], Kind.FILTER, PathFilter(filter.groupValues[1], filter.groupValues[2]))
        }
    }
}
