package bg.taxfiller.jurisdiction

/** A semantic version `major.minor.patch` of an adapter module. Pre-release and build suffixes are not used. */
data class AdapterVersion(
    val major: Int,
    val minor: Int,
    val patch: Int,
) : Comparable<AdapterVersion> {
    init {
        require(major >= 0 && minor >= 0 && patch >= 0) { "version numbers are never negative" }
    }

    override fun compareTo(other: AdapterVersion): Int = compareValuesBy(this, other, { it.major }, { it.minor }, { it.patch })

    override fun toString(): String = "$major.$minor.$patch"

    /** Parses versions. */
    companion object {
        private val SHAPE = Regex("(\\d+)(?:\\.(\\d+))?(?:\\.(\\d+))?")

        /** Parses `3`, `3.1` or `3.1.2`; missing parts are 0. */
        fun parse(raw: String): AdapterVersion {
            val match = requireNotNull(SHAPE.matchEntire(raw.trim())) { "not an adapter version: $raw" }
            val (major, minor, patch) = match.destructured
            return AdapterVersion(major.toInt(), minor.toIntOrNull() ?: 0, patch.toIntOrNull() ?: 0)
        }
    }
}

/**
 * The adapter a pack needs, as its header writes it: `<adapter id>@<range>`, for example `bg@^3` (any 3.x from 3.0.0)
 * or `bg@3.1.0` (exactly that version). A caret range accepts versions with the same major number that are not older.
 */
data class AdapterRequirement(
    val adapterId: String,
    val minimum: AdapterVersion,
    val caret: Boolean,
) {
    /** True when an adapter called [id] at [version] serves this requirement. */
    fun isSatisfiedBy(
        id: String,
        version: AdapterVersion,
    ): Boolean {
        if (id != adapterId) return false
        if (!caret) return version == minimum
        return version.major == minimum.major && version >= minimum
    }

    override fun toString(): String = "$adapterId@${if (caret) "^" else ""}$minimum"

    /** Parses requirements. */
    companion object {
        private val SHAPE = Regex("([a-z][a-z0-9_-]*)@(\\^?)(.+)")

        /** Parses `bg@^3` or `bg@3.1.0`. */
        fun parse(raw: String): AdapterRequirement {
            val match = requireNotNull(SHAPE.matchEntire(raw.trim())) { "not an adapter requirement: $raw" }
            val (id, caret, version) = match.destructured
            return AdapterRequirement(id, AdapterVersion.parse(version), caret.isNotEmpty())
        }
    }
}
